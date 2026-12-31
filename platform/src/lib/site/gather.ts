import "server-only";
import { allowedByRobots, fetchPage } from "@/lib/audit";
import { safeFetch } from "@/lib/safe-fetch";
import { mapLimit } from "@/lib/util";
import { readPage, type PageContent } from "./read-page";

export type Gathered = { pages: PageContent[]; problem: string | null };

const USEFUL = /about|service|menu|gallery|portfolio|work|project|product|price|pricing|rates|faq|contact|location|hours|team|story|treatment|class/i;

/** Reads the front page and up to five useful pages it links to. */
export async function gatherWebsite(website: string): Promise<Gathered> {
  if (!(await allowedByRobots(website))) return { pages: [], problem: "Their website asks automated visitors to stay away, so nothing was copied from it." };
  let home: PageContent;
  try {
    const { res, html } = await fetchPage(website);
    if (res.status >= 400) return { pages: [], problem: `Their website returned an error (${res.status}), so nothing was copied from it.` };
    home = readPage(html, res.url);
  } catch (e) {
    return { pages: [], problem: `Their website couldn't be read: ${(e as Error).message}` };
  }

  const origin = new URL(home.url).host;
  const seen = new Set([norm(home.url)]);
  const next: string[] = [];
  for (const l of home.links) {
    const u = new URL(l.url);
    if (u.host !== origin || /\.(pdf|jpe?g|png|zip|docx?)$/i.test(u.pathname)) continue;
    if (!USEFUL.test(u.pathname) && !USEFUL.test(l.text)) continue;
    if (seen.has(norm(l.url))) continue;
    seen.add(norm(l.url));
    next.push(l.url);
    if (next.length === 5) break;
  }

  const rest = await mapLimit(next, 2, async (url) => {
    try {
      if (!(await allowedByRobots(url))) return null;
      const { res, html } = await fetchPage(url);
      return res.status < 400 && /html/.test(res.type || "html") ? readPage(html, res.url) : null;
    } catch {
      return null;
    }
  });
  return { pages: [home, ...rest.filter((p): p is PageContent => !!p)], problem: null };
}

const norm = (u: string) => {
  const x = new URL(u);
  return x.host + x.pathname.replace(/\/+$/, "");
};

export type Picture = { url: string; alt: string; name: string; mime: string; bytes: Buffer };

/** Identifies an image from its first bytes; the server's own label isn't trusted. */
export function sniffImage(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("latin1") === "GIF8") return "image/gif";
  if (b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (b.subarray(4, 12).toString("latin1").startsWith("ftypavif")) return "image/avif";
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(b.subarray(0, 2000).toString("utf8"))) return "image/svg+xml";
  return null;
}

/** Width and height for the common formats, or null when unknown. */
export function imageSize(b: Buffer, mime: string): { w: number; h: number } | null {
  if (mime === "image/png" && b.length > 24) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (mime === "image/gif") return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (mime === "image/jpeg") {
    let i = 2;
    while (i + 9 < b.length && b[i] === 0xff) {
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

export async function fetchPictures(pages: PageContent[]): Promise<{ logo: Picture | null; photos: Picture[] }> {
  const get = async (url: string, alt: string): Promise<Picture | null> => {
    try {
      const res = await safeFetch(url, { maxBytes: 4_000_000, accept: "image/*", timeoutMs: 12_000 });
      const mime = res.status === 200 ? sniffImage(res.body) : null;
      if (!mime) return null;
      return { url, alt, mime, bytes: res.body, name: decodeURI(new URL(url).pathname.split("/").pop() || "image").slice(0, 120) };
    } catch {
      return null;
    }
  };
  const list = new Map<string, string>();
  for (const p of pages) for (const i of p.images) if (!list.has(i.url)) list.set(i.url, i.alt);
  const [logo, found] = await Promise.all([
    pages[0]?.logo ? get(pages[0].logo, "Logo") : null,
    mapLimit([...list].slice(0, 16), 4, ([url, alt]) => get(url, alt)),
  ]);
  const photos = found.filter((p): p is Picture => {
    if (!p || p.mime === "image/svg+xml") return false;
    const size = imageSize(p.bytes, p.mime);
    return size ? size.w >= 380 && size.h >= 240 : p.bytes.length > 25_000;
  });
  return { logo, photos: photos.slice(0, 10) };
}
