import "server-only";
import { and, desc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { SiteDoc } from "./site/doc";

/** Saves only if nobody else saved since `revision`; returns the new revision or null. */
export async function saveSite(id: string, doc: SiteDoc, revision: number) {
  const db = await getDb();
  const [row] = await db
    .update(schema.sites)
    .set({ doc, revision: sql`${schema.sites.revision} + 1`, updatedAt: new Date() })
    .where(and(eq(schema.sites.id, id), eq(schema.sites.revision, revision)))
    .returning({ revision: schema.sites.revision });
  return row?.revision ?? null;
}

const KEEP_VERSIONS = 40;

export async function addVersion(siteId: string, label: string, doc: SiteDoc) {
  const db = await getDb();
  await db.insert(schema.siteVersions).values({ siteId, label: label.slice(0, 200), doc });
  const keep = db.select({ id: schema.siteVersions.id }).from(schema.siteVersions).where(eq(schema.siteVersions.siteId, siteId)).orderBy(desc(schema.siteVersions.createdAt)).limit(KEEP_VERSIONS);
  await db.delete(schema.siteVersions).where(and(eq(schema.siteVersions.siteId, siteId), notInArray(schema.siteVersions.id, keep)));
}

/** Replaces stored-file addresses with the files themselves so the page works on its own. */
export async function inlineImages(html: string) {
  const ids = [...new Set([...html.matchAll(/\/files\/([0-9a-f-]{36})/g)].map((m) => m[1]))];
  if (!ids.length) return html;
  const files = await (await getDb()).select().from(schema.assets).where(inArray(schema.assets.id, ids));
  const byId = new Map(files.map((f) => [f.id, `data:${f.mime};base64,${f.bytes.toString("base64")}`]));
  return html.replace(/\/files\/([0-9a-f-]{36})/g, (all, id) => byId.get(id) ?? all);
}
