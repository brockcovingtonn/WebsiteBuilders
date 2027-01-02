import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { newToken } from "./auth";
import { parseSteps } from "./care";
import { baseUrl, getSettings, isUuid } from "./data";
import { getDb, schema } from "./db";

const { assets, businesses, launchSteps, requests, sites } = schema;

/** Gives a new client the usual checklist. Does nothing if they have one. */
export async function startLaunch(businessId: string) {
  const db = await getDb();
  const [any] = await db.select({ id: launchSteps.id }).from(launchSteps).where(eq(launchSteps.businessId, businessId)).limit(1);
  if (any) return;
  await db.update(businesses).set({ clientToken: newToken(24) }).where(and(eq(businesses.id, businessId), isNull(businesses.clientToken)));
  const steps = parseSteps((await getSettings()).launchSteps);
  // Two people starting it together end up with one list, not two.
  if (steps.length) await db.insert(launchSteps).values(steps.map((s, position) => ({ businessId, position, ...s }))).onConflictDoNothing();
}

export const getSteps = async (businessId: string) => (await getDb()).select().from(launchSteps).where(eq(launchSteps.businessId, businessId)).orderBy(asc(launchSteps.position));
export const getRequests = async (businessId: string) => (await getDb()).select().from(requests).where(eq(requests.businessId, businessId)).orderBy(desc(requests.createdAt)).limit(100);

export type Care = { requests: number; step: string | null; live: boolean; done: number; steps: number };

/** Where each client stands. */
export async function careFor(ids: string[]): Promise<Map<string, Care>> {
  const out = new Map<string, Care>(ids.map((id) => [id, { requests: 0, step: null, live: false, done: 0, steps: 0 }]));
  if (!ids.length) return out;
  const db = await getDb();
  const [open, steps, live] = await Promise.all([
    db.select({ id: requests.businessId, n: count() }).from(requests).where(and(inArray(requests.businessId, ids), inArray(requests.status, ["new", "doing"]))).groupBy(requests.businessId),
    db.select().from(launchSteps).where(inArray(launchSteps.businessId, ids)).orderBy(asc(launchSteps.position)),
    db.selectDistinct({ id: sites.businessId }).from(sites).where(and(inArray(sites.businessId, ids), isNotNull(sites.liveAt))),
  ]);
  for (const r of open) out.get(r.id)!.requests = r.n;
  for (const l of live) out.get(l.id)!.live = true;
  for (const s of steps) {
    const c = out.get(s.businessId)!;
    c.steps++;
    if (s.doneAt) c.done++;
    else c.step ??= s.text;
  }
  return out;
}

/** The client a private page belongs to. Only works while they are a client. */
export async function openClient(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const [b] = await (await getDb()).select().from(businesses).where(and(eq(businesses.clientToken, token), eq(businesses.stage, "client")));
  return b ?? null;
}
export const clientUrl = (token: string) => `${baseUrl()}/c/${token}`;

/** The site pictures from a client belong with: the live one, otherwise the newest. */
export async function mainSite(businessId: string) {
  const [s] = await (await getDb())
    .select({ id: sites.id, liveAt: sites.liveAt })
    .from(sites)
    .where(eq(sites.businessId, businessId))
    .orderBy(sql`${sites.liveAt} desc nulls last`, desc(sites.createdAt))
    .limit(1);
  return s ?? null;
}

/** Keeps only pictures that were stored for this client's own sites. */
export async function ownPhotos(businessId: string, ids: string[]) {
  const valid = [...new Set(ids.filter(isUuid))].slice(0, 6);
  if (!valid.length) return [];
  const rows = await (await getDb()).select({ id: assets.id }).from(assets).innerJoin(sites, eq(sites.id, assets.siteId)).where(and(inArray(assets.id, valid), eq(sites.businessId, businessId)));
  const found = new Set(rows.map((r) => r.id));
  return valid.filter((id) => found.has(id));
}

/** A live site by its own ID or by the client's domain. */
export async function liveSite(key: string) {
  const db = await getDb();
  const pick = { id: sites.id, doc: sites.liveDoc, liveAt: sites.liveAt, domain: businesses.domain, seen: businesses.domainSeenAt, businessId: businesses.id };
  const [row] = await db.select(pick).from(sites).innerJoin(businesses, eq(businesses.id, sites.businessId)).where(and(isUuid(key) ? eq(sites.id, key) : eq(businesses.domain, key), isNotNull(sites.liveDoc))).limit(1);
  return row?.doc ? { ...row, doc: row.doc } : null;
}

/** Remembers that a domain really leads here, at most once a day. */
export async function markSeen(site: { businessId: string; seen: Date | null }) {
  if (site.seen && Date.now() - site.seen.getTime() < 86_400_000) return;
  await (await getDb()).update(businesses).set({ domainSeenAt: new Date() }).where(eq(businesses.id, site.businessId));
}

export const newRequests = async () => (await (await getDb()).select({ n: count() }).from(requests).innerJoin(businesses, eq(businesses.id, requests.businessId)).where(and(eq(requests.status, "new"), eq(businesses.stage, "client"))))[0].n;

export async function openRequests(limit = 50) {
  return (await getDb())
    .select({ r: requests, name: businesses.name })
    .from(requests)
    .innerJoin(businesses, eq(businesses.id, requests.businessId))
    .where(and(eq(businesses.stage, "client"), inArray(requests.status, ["new", "doing"]), isNull(requests.closedAt)))
    .orderBy(asc(requests.createdAt))
    .limit(limit);
}
