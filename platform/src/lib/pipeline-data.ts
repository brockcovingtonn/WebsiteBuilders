import "server-only";
import { desc, eq, inArray, max, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Business, Stage } from "./db/schema";
import { nextStep, type NextStep, type Signals } from "./pipeline";
import { careFor, type Care } from "./clients";
import { totals } from "./proposal";
import { today } from "./data";

const { activities, businesses, proposals, shares, sites } = schema;
const localDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: process.env.TEAM_TIMEZONE || "America/Los_Angeles" });

export type Lead = { b: Business; step: NextStep; offer: { once: number; month: number } | null };

/** Every business in these stages with its next step, most urgent first. */
export async function leads(stages: Stage[]): Promise<Lead[]> {
  const db = await getDb();
  const list = await db.select().from(businesses).where(inArray(businesses.stage, stages)).limit(1000);
  if (!list.length) return [];
  const ids = list.map((b) => b.id);
  const [touch, siteRows, shareRows, offers, care] = await Promise.all([
    db.select({ id: activities.businessId, at: max(activities.createdAt) }).from(activities).where(inArray(activities.businessId, ids)).groupBy(activities.businessId),
    db.selectDistinct({ id: sites.businessId }).from(sites).where(inArray(sites.businessId, ids)),
    db.select({ id: sites.businessId, live: sql<boolean>`bool_or(${shares.revokedAt} is null and ${shares.expiresAt} > now())`, seen: max(shares.lastViewedAt) }).from(shares).innerJoin(sites, eq(sites.id, shares.siteId)).where(inArray(sites.businessId, ids)).groupBy(sites.businessId),
    db.select().from(proposals).where(inArray(proposals.businessId, ids)).orderBy(desc(proposals.createdAt)),
    stages.includes("client") ? careFor(list.filter((b) => b.stage === "client").map((b) => b.id)) : Promise.resolve(new Map<string, Care>()),
  ]);
  const touched = new Map(touch.map((t) => [t.id, t.at]));
  const withSite = new Set(siteRows.map((s) => s.id));
  const share = new Map(shareRows.map((s) => [s.id, s]));
  const offer = new Map<string, (typeof offers)[number]>();
  for (const p of offers) if (!offer.has(p.businessId)) offer.set(p.businessId, p);

  const now = today();
  return list
    .map((b) => {
      const p = offer.get(b.id);
      const s = share.get(b.id);
      const signals: Signals = {
        stage: b.stage,
        followUpOn: b.followUpOn,
        followUpNote: b.followUpNote,
        hasSite: withSite.has(b.id),
        hasLink: !!s?.live,
        sampleSeen: s?.seen ? localDay(s.seen) : null,
        proposal: p ? { status: p.status, seen: p.views > 0, sentOn: p.sentAt ? localDay(p.sentAt) : null, validUntil: p.validUntil } : null,
        care: care.get(b.id),
        lastTouch: localDay(touched.get(b.id) ?? b.createdAt),
      };
      return { b, step: nextStep(signals, now), offer: p && ["sent", "accepted"].includes(p.status) ? totals(p.items) : null };
    })
    .sort((x, y) => Number(y.step.now) - Number(x.step.now) || (x.b.followUpOn ?? "9").localeCompare(y.b.followUpOn ?? "9") || (y.b.score ?? 0) - (x.b.score ?? 0) || x.b.name.localeCompare(y.b.name));
}
