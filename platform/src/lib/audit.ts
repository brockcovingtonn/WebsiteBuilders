import "server-only";
import robotsParser from "robots-parser";
import { FetchProblem, safeFetch, USER_AGENT, type Fetched } from "./safe-fetch";
import { readPage } from "./site/read-page";
import { judgePage, type SiteAudit } from "./scoring";

const HTML = "text/html,application/xhtml+xml";
const MAX_HTML = 3_000_000;

export async function allowedByRobots(url: string): Promise<boolean> {
  const robotsUrl = new URL("/robots.txt", url).toString();
  try {
    const res = await safeFetch(robotsUrl, { maxBytes: 500_000, accept: "text/plain", timeoutMs: 6000 });
    if (res.status !== 200 || /html/.test(res.type)) return true;
    return robotsParser(robotsUrl, res.body.toString("utf8")).isAllowed(url, USER_AGENT) !== false;
  } catch {
    return true;
  }
}

export function decode(res: Fetched) {
  const head = res.body.subarray(0, 2048).toString("latin1");
  const charset = res.type.match(/charset=["']?([\w-]+)/i)?.[1] ?? head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(res.body);
  } catch {
    return res.body.toString("utf8");
  }
}

export async function fetchPage(url: string) {
  const res = await safeFetch(url, { maxBytes: MAX_HTML, accept: HTML });
  return { res, html: decode(res) };
}

const broken = (note: string): SiteAudit => ({ state: "broken", note, findings: [note], need: 60 });
const unknown = (note: string): SiteAudit => ({ state: "unknown", note, findings: [], need: null });

export async function auditWebsite(b: { website: string | null; socials: string[]; contractor?: boolean; websiteKnown?: boolean }): Promise<SiteAudit> {
  if (!b.website) {
    if (b.websiteKnown === false) return unknown("Website not looked up yet");
    return b.socials.length
      ? { state: "social_only", note: "Only a social media page, no website listed", findings: [], need: 55 }
      : { state: "none", note: "No website listed", findings: [], need: 60 };
  }

  if (!(await allowedByRobots(b.website))) return unknown("Site asks automated visitors to stay away; open it to check");

  let page: Awaited<ReturnType<typeof fetchPage>>;
  try {
    page = await fetchPage(b.website);
  } catch (e) {
    if (!(e instanceof FetchProblem)) throw e;
    switch (e.kind) {
      case "dns":
        return broken("Website address no longer exists");
      case "refused":
        return broken("Website is offline");
      case "certificate":
        return { ...broken("Security certificate is invalid, so visitors see a warning page"), need: 50 };
      default:
        return unknown(`Couldn't check it: ${e.message.toLowerCase()}`);
    }
  }

  const { res, html } = page;
  if ([401, 403, 405, 406, 429, 503].includes(res.status)) return unknown("Site blocks automated visits; open it to check");
  if (res.status >= 400) return broken(`Website shows an error page (${res.status})`);

  const p = readPage(html, res.url);
  if (/(domain (name )?(is|may be) for sale|buy this domain|domain (is )?parked|this site can.t be reached|account (has been )?suspended)/i.test(p.text.slice(0, 3000)) && p.words < 400) {
    return broken("Website is a parked or suspended page");
  }
  const { need, findings } = judgePage({ ...p, missingLicense: !!b.contractor && !/lic(en[sc]e)?\b[^\n\d]{0,20}\d{5,7}/i.test(p.text) }, { https: res.url.startsWith("https:"), ms: res.ms, year: new Date().getFullYear() });
  return {
    state: "ok",
    note: need >= 40 ? "Website is badly out of date" : need >= 20 ? "Website has clear problems" : need > 0 ? "Website is mostly fine" : "Website looks good",
    url: res.url,
    title: p.title.slice(0, 200),
    description: p.description.slice(0, 300),
    image: p.images[0]?.url,
    platform: p.generator.slice(0, 60),
    ms: res.ms,
    findings,
    need,
  };
}
