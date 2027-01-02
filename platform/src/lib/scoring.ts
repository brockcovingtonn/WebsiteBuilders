export type ScoreReason = { points: number; text: string };

export type SiteAudit = {
  /** ok: read it. broken: visitors can't use it. unknown: we couldn't tell. */
  state: "ok" | "broken" | "unknown" | "none" | "social_only";
  note: string;
  url?: string;
  title?: string;
  description?: string;
  image?: string;
  platform?: string;
  ms?: number;
  findings: string[];
  /** 0 to 60: how much a new website would help. */
  need: number | null;
};

type PageFacts = {
  title: string;
  description: string;
  words: number;
  scripts: number;
  hasViewport: boolean;
  hasPhoneLink: boolean;
  hasForm: boolean;
  hasStructuredData: boolean;
  oldMarkup: boolean;
  copyrightYear: number | null;
  emails: string[];
  /** California contractors must show their licence number in advertising. */
  missingLicense?: boolean;
};

export function judgePage(p: PageFacts, ctx: { https: boolean; ms: number; year: number }): { need: number; findings: string[] } {
  const checks: [boolean, number, string][] = [
    [!p.hasViewport, 25, "Not set up for phones"],
    [!ctx.https, 15, "No secure connection, so browsers show a warning"],
    [p.oldMarkup, 15, "Built with outdated page code"],
    [p.copyrightYear !== null && ctx.year - p.copyrightYear >= 3, 10, `Footer still says ${p.copyrightYear}`],
    [ctx.ms > 4000, 8, `Slow to respond (${(ctx.ms / 1000).toFixed(1)} seconds)`],
    [!p.hasPhoneLink, 6, "Phone number can't be tapped to call"],
    [!p.hasForm && !p.emails.length, 6, "No contact form or email address on the front page"],
    [!!p.missingLicense, 6, "No contractor license number on the front page"],
    [!p.description, 5, "No description for search results"],
    [!p.title || /^(home|index|untitled)/i.test(p.title), 5, "Weak page title for search results"],
    [!p.hasStructuredData, 3, "Hours and address aren't marked up for Google"],
    // Pages drawn by script look empty to us, so only call a page thin when there is little script.
    [p.words < 80 && p.scripts < 5, 8, "Very little content"],
  ];
  const hits = checks.filter(([hit]) => hit);
  return { need: Math.min(60, hits.reduce((n, [, pts]) => n + pts, 0)), findings: hits.map(([, , t]) => t) };
}

/**
 * Opportunity score, 0 to 100: up to 60 for how much they need a site and up
 * to 40 for how reachable and established they look. Null until the website
 * has been checked, so an unchecked business is never ranked on a guess.
 */
export function scoreBusiness(b: { phone: string | null; email: string | null; confidence: number | null; attribution: string | null; address: string | null; licenseNo?: string | null; audit: SiteAudit | null }) {
  if (!b.audit || b.audit.need === null) return { score: null, reasons: [] as ScoreReason[] };
  const reasons: ScoreReason[] = [];
  const add = (hit: boolean, points: number, text: string) => hit && reasons.push({ points, text });
  add(b.audit.need > 0, b.audit.need, b.audit.note);
  add(!!b.phone, 12, "Has a phone number");
  add(!!b.email, 8, "Has an email address");
  const sure = (b.confidence ?? 0) >= 0.8;
  add(sure || !!b.licenseNo, 10, sure ? "Strong evidence it's in business" : "Has a state contractor license");
  add(!!b.address, 5, "Has a street address");
  add((b.attribution ?? "").split(", ").filter((s) => s && !s.startsWith("Overture")).length > 1, 5, "Listed in more than one directory");
  return { score: Math.min(100, reasons.reduce((n, r) => n + r.points, 0)), reasons };
}
