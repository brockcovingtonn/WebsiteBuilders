import "server-only";
import { cache } from "react";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import { DEFAULT_STEPS } from "./care";
import type { Stage } from "./db/schema";

export const SETTINGS = {
  companyName: "Your Studio",
  postalAddress: "",
  proposalTerms: "",
  launchSteps: DEFAULT_STEPS,
} as const;
export type Settings = { -readonly [K in keyof typeof SETTINGS]: string };

export const getSettings = cache(async (): Promise<Settings> => {
  const rows = await (await getDb()).select().from(schema.settings);
  return { ...SETTINGS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
});

export async function logActivity(a: typeof schema.activities.$inferInsert) {
  await (await getDb()).insert(schema.activities).values(a);
}

export const isUuid = (s: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s);

export async function getBusiness(id: string) {
  if (!isUuid(id)) return null;
  const [b] = await (await getDb()).select().from(schema.businesses).where(eq(schema.businesses.id, id));
  return b ?? null;
}

export async function getSite(id: string) {
  if (!isUuid(id)) return null;
  const [s] = await (await getDb()).select().from(schema.sites).where(eq(schema.sites.id, id));
  return s ?? null;
}

export const STAGE_LABEL: Record<Stage, string> = {
  found: "Found",
  good_fit: "Good fit",
  contacted: "Contacted",
  talking: "Talking",
  proposal: "Proposal sent",
  client: "Client",
  lost: "Lost",
  not_a_fit: "Not a fit",
};

/** Moves a business forward to `stage` unless it is already past it. */
export async function advanceStage(id: string, stage: Stage, from: Stage[]) {
  const db = await getDb();
  await db
    .update(schema.businesses)
    .set({ stage, updatedAt: new Date() })
    .where(and(eq(schema.businesses.id, id), sql`${schema.businesses.stage} in (${sql.join(from.map((f) => sql`${f}`), sql`, `)})`));
}

export async function siteImages(siteId: string) {
  const rows = await (await getDb())
    .select({ id: schema.assets.id, name: schema.assets.name })
    .from(schema.assets)
    .where(eq(schema.assets.siteId, siteId))
    .orderBy(desc(schema.assets.createdAt));
  return rows.map((r) => ({ src: `/files/${r.id}`, name: r.name }));
}

/** Render sets RENDER_EXTERNAL_URL itself, so APP_URL is only needed there for a custom domain. */
export const baseUrl = () => (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:4000").replace(/\/+$/, "");
/** Today's date where the team works; servers usually run on UTC. */
export const today = () => new Date().toLocaleDateString("en-CA", { timeZone: process.env.TEAM_TIMEZONE || "America/Los_Angeles" });
