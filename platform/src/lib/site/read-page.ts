import "server-only";
import { parse, type DefaultTreeAdapterTypes as T } from "parse5";
import { isSocial } from "@/lib/discovery/directory";

type Node = T.Node;
type Element = T.Element;

export type PageImage = { url: string; alt: string };
export type PageContent = {
  url: string;
  title: string;
  description: string;
  lang: string;
  headings: string[];
  /** Readable text in page order, with headings marked. */
  text: string;
  words: number;
  links: { url: string; text: string }[];
  socials: string[];
  phones: string[];
  emails: string[];
  images: PageImage[];
  logo: string | null;
  colors: string[];
  address: string | null;
  hours: { days: string; time: string }[];
  generator: string;
  hasViewport: boolean;
  hasForm: boolean;
  hasPhoneLink: boolean;
  hasStructuredData: boolean;
  oldMarkup: boolean;
  scripts: number;
  copyrightYear: number | null;
};

const SKIP = new Set(["script", "style", "noscript", "template", "svg", "iframe", "head"]);
const BLOCK = new Set(["p", "li", "div", "section", "article", "td", "th", "h1", "h2", "h3", "h4", "h5", "blockquote", "br", "dt", "dd", "figcaption", "address", "tr"]);

const isEl = (n: Node): n is Element => "tagName" in n;
const attr = (e: Element, name: string) => e.attrs.find((a) => a.name === name)?.value?.trim() ?? "";
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Depth-first walk with an explicit stack, so deeply nested pages can't overflow it. */
function walk(root: Node, visit: (e: Element) => boolean | void, onText?: (t: string) => void, onLeave?: (e: Element) => void) {
  const stack: (Node | { leave: Element })[] = [root];
  while (stack.length) {
    const n = stack.pop()!;
    if ("leave" in n) {
      onLeave?.(n.leave);
      continue;
    }
    if (n.nodeName === "#text") {
      onText?.((n as T.TextNode).value);
      continue;
    }
    if (isEl(n)) {
      if (visit(n) === false) continue;
      stack.push({ leave: n });
    }
    if ("childNodes" in n) for (let i = n.childNodes.length - 1; i >= 0; i--) stack.push(n.childNodes[i]);
  }
}

function textOf(e: Element) {
  const parts: string[] = [];
  walk(e, (c) => (SKIP.has(c.tagName) ? false : undefined), (t) => parts.push(t), (c) => BLOCK.has(c.tagName) && parts.push(" "));
  return squash(parts.join(""));
}

export function readPage(html: string, pageUrl: string): PageContent {
  const doc = parse(html);
  const abs = (href: string) => {
    try {
      const u = new URL(href, pageUrl);
      return /^https?:$/.test(u.protocol) ? u.toString() : null;
    } catch {
      return null;
    }
  };

  const meta: Record<string, string> = {};
  const headings: string[] = [];
  const links: PageContent["links"] = [];
  const images: PageImage[] = [];
  const phones = new Set<string>();
  const emails = new Set<string>();
  const ld: unknown[] = [];
  let title = "";
  let lang = "";
  let icon: string | null = null;
  let logo: string | null = null;
  let hasForm = false;
  let hasPhoneLink = false;
  let oldMarkup = false;
  let scripts = 0;
  let styleText = "";

  walk(doc, (e) => {
    switch (e.tagName) {
      case "html":
        lang = attr(e, "lang");
        break;
      case "title":
        title ||= squash(e.childNodes.map((c) => ("value" in c ? c.value : "")).join(""));
        break;
      case "meta": {
        const key = (attr(e, "name") || attr(e, "property")).toLowerCase();
        if (key) meta[key] ??= attr(e, "content");
        break;
      }
      case "link":
        if (/apple-touch-icon/.test(attr(e, "rel"))) icon ??= abs(attr(e, "href"));
        break;
      case "style":
        if (styleText.length < 200_000) styleText += e.childNodes.map((c) => ("value" in c ? c.value : "")).join("");
        break;
      case "script": {
        scripts++;
        if (attr(e, "type") === "application/ld+json") {
          try {
            ld.push(JSON.parse(e.childNodes.map((c) => ("value" in c ? c.value : "")).join("")));
          } catch {}
        }
        break;
      }
      case "h1":
      case "h2":
      case "h3": {
        const t = textOf(e);
        if (t && t.length < 200) headings.push(t);
        break;
      }
      case "form":
        hasForm = true;
        break;
      case "font":
      case "center":
      case "marquee":
      case "frameset":
        oldMarkup = true;
        break;
      case "a": {
        const href = attr(e, "href");
        if (/^tel:/i.test(href)) {
          hasPhoneLink = true;
          phones.add(decodeURIComponentSafe(href.slice(4)));
        } else if (/^mailto:/i.test(href)) {
          const m = decodeURIComponentSafe(href.slice(7)).split("?")[0].toLowerCase();
          if (/^\S+@\S+\.\S+$/.test(m)) emails.add(m);
        } else {
          const url = href && !href.startsWith("#") ? abs(href) : null;
          if (url) links.push({ url, text: textOf(e).slice(0, 100) });
        }
        break;
      }
      case "img": {
        const src = attr(e, "data-src") || attr(e, "data-lazy-src") || attr(e, "src") || biggest(attr(e, "srcset"));
        const url = src && !src.startsWith("data:") ? abs(src) : null;
        if (!url) break;
        const alt = squash(attr(e, "alt")).slice(0, 200);
        const w = Number(attr(e, "width")) || 0;
        const h = Number(attr(e, "height")) || 0;
        if (/logo/i.test(`${url} ${alt} ${attr(e, "class")} ${attr(e, "id")}`)) {
          logo ??= url;
        } else if (!((w && w < 120) || (h && h < 120)) && !/(sprite|icon|pixel|badge|spacer|avatar|button)/i.test(url)) {
          if (!images.some((i) => i.url === url)) images.push({ url, alt });
        }
        break;
      }
    }
  });

  const lines: string[] = [];
  let line = "";
  const flush = (prefix = "") => {
    const t = squash(line);
    line = "";
    if (t && lines.at(-1) !== prefix + t) lines.push(prefix + t);
  };
  walk(
    doc,
    (e) => {
      if (SKIP.has(e.tagName) || attr(e, "aria-hidden") === "true") return false;
      if (BLOCK.has(e.tagName)) flush();
    },
    (t) => (line += t),
    (e) => {
      if (/^h[1-5]$/.test(e.tagName)) flush("## ");
      else if (BLOCK.has(e.tagName)) flush();
    },
  );
  flush();
  const text = lines.join("\n");

  for (const m of text.matchAll(/(?:\+?1[-. ]?)?\(?\b\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b/g)) phones.add(m[0].trim());
  for (const m of text.matchAll(/[\w.+-]+@[\w-]+\.[\w.-]*[a-z]/gi)) emails.add(m[0].toLowerCase());
  const years = [...text.matchAll(/(?:©|\(c\)|copyright)[^\n]{0,30}?((?:19|20)\d{2})(?:\s*[-–]\s*((?:19|20)\d{2}))?/gi)].map((m) => Number(m[2] ?? m[1]));

  const business = findBusinessData(ld);
  const og = meta["og:image"] ? abs(meta["og:image"]) : null;
  if (og && !images.some((i) => i.url === og) && !/logo/i.test(og)) images.unshift({ url: og, alt: "" });
  const phone = str(business?.telephone);
  if (phone) phones.add(phone);

  return {
    url: pageUrl,
    title,
    description: meta["description"] || meta["og:description"] || "",
    lang,
    headings,
    text,
    words: text.split(/\s+/).filter(Boolean).length,
    links,
    socials: [...new Set(links.map((l) => l.url).filter(isSocial))].filter((u) => !/share|intent|sharer/i.test(u)),
    phones: [...phones].slice(0, 5),
    emails: [...emails].filter((e) => !/\.(png|jpe?g|gif|webp|svg)$|@(example|sentry|wixpress)\./.test(e)).slice(0, 5),
    images,
    logo: logo ?? icon,
    colors: findColors(meta["theme-color"], styleText),
    address: formatAddress(business?.address),
    hours: formatHours(business),
    generator: meta["generator"] ?? guessBuilder(html),
    hasViewport: /width\s*=\s*device-width/i.test(meta["viewport"] ?? ""),
    hasForm,
    hasPhoneLink,
    hasStructuredData: !!business,
    oldMarkup,
    scripts,
    copyrightYear: years.length ? Math.max(...years) : null,
  };
}

function biggest(srcset: string) {
  return srcset.split(/,\s+/).map((s) => s.trim().split(/\s+/)[0]).filter(Boolean).at(-1) ?? "";
}

function decodeURIComponentSafe(s: string) {
  try {
    return decodeURIComponent(s).trim();
  } catch {
    return s.trim();
  }
}

function guessBuilder(html: string) {
  if (/static\.wixstatic\.com/.test(html)) return "Wix";
  if (/squarespace\.com|squarespace-cdn/.test(html)) return "Squarespace";
  if (/wsimg\.com/.test(html)) return "GoDaddy";
  if (/editmysite\.com|weebly/.test(html)) return "Weebly";
  if (/cdn\.shopify\.com/.test(html)) return "Shopify";
  if (/wp-content/.test(html)) return "WordPress";
  return "";
}

type Json = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The structured-data entry that looks like the business itself. */
function findBusinessData(roots: unknown[]): Json | null {
  const queue = [...roots];
  for (let i = 0; i < queue.length && i < 500; i++) {
    const n = queue[i];
    if (Array.isArray(n)) queue.push(...n.slice(0, 50));
    else if (n && typeof n === "object") {
      const o = n as Json;
      if (o.address || o.openingHoursSpecification || o.openingHours) return o;
      if (Array.isArray(o["@graph"])) queue.push(...(o["@graph"] as unknown[]).slice(0, 50));
    }
  }
  return null;
}

function formatAddress(a: unknown): string | null {
  const v = Array.isArray(a) ? a[0] : a;
  if (typeof v === "string") return squash(v).slice(0, 300) || null;
  if (!v || typeof v !== "object") return null;
  const o = v as Json;
  const s = [str(o.streetAddress), str(o.addressLocality), [str(o.addressRegion), str(o.postalCode)].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return s.slice(0, 300) || null;
}

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function formatHours(b: Json | null): PageContent["hours"] {
  const specs = b?.openingHoursSpecification;
  const byDay = new Map<string, string>();
  for (const s of Array.isArray(specs) ? specs : specs ? [specs] : []) {
    if (!s || typeof s !== "object") continue;
    const o = s as Json;
    const days = (Array.isArray(o.dayOfWeek) ? o.dayOfWeek : [o.dayOfWeek]).map((d) => str(d).split("/").pop()!);
    const opens = clock(str(o.opens));
    const closes = clock(str(o.closes));
    if (!opens || !closes) continue;
    for (const d of days) if (DAYS.includes(d)) byDay.set(d, opens === closes ? "Closed" : `${opens} to ${closes}`);
  }
  return groupDays(byDay);
}

/** Monday..Friday with the same hours become one "Monday to Friday" row. */
export function groupDays(byDay: Map<string, string>) {
  const rows: { from: string; to: string; time: string }[] = [];
  for (const d of DAYS) {
    const time = byDay.get(d);
    if (!time) continue;
    const last = rows.at(-1);
    if (last && last.time === time && DAYS.indexOf(last.to) === DAYS.indexOf(d) - 1) last.to = d;
    else rows.push({ from: d, to: d, time });
  }
  return rows.map((r) => ({ days: r.from === r.to ? r.from : `${r.from} to ${r.to}`, time: r.time }));
}

function clock(t: string) {
  const m = t.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return "";
  const h = Number(m[1]) % 24;
  return `${h % 12 || 12}${m[2] === "00" ? "" : `:${m[2]}`} ${h < 12 ? "am" : "pm"}`;
}

/** Saturated colours used by the page, most frequent first; greys are ignored. */
function findColors(themeColor: string | undefined, css: string) {
  const counts = new Map<string, number>();
  const add = (raw: string, n: number) => {
    let h = raw.toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(h)) h = "#" + [...h.slice(1)].map((c) => c + c).join("");
    if (!/^#[0-9a-f]{6}$/.test(h)) return;
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    if (Math.max(r, g, b) - Math.min(r, g, b) < 40) return;
    counts.set(h, (counts.get(h) ?? 0) + n);
  };
  if (themeColor) add(themeColor.trim(), 1000);
  for (const m of css.matchAll(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/gi)) add(m[0], 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([c]) => c);
}
