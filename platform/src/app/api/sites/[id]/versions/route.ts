import { and, desc, eq } from "drizzle-orm";
import { fail } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { isUuid } from "@/lib/data";
import { getDb, schema } from "@/lib/db";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return fail("Your session ended. Sign in again.", 401);
  const { id } = await ctx.params;
  if (!isUuid(id)) return fail("That site no longer exists.", 404);
  const db = await getDb();
  const version = new URL(req.url).searchParams.get("version");
  if (version) {
    if (!isUuid(version)) return fail("That version no longer exists.", 404);
    const [row] = await db.select({ doc: schema.siteVersions.doc }).from(schema.siteVersions).where(and(eq(schema.siteVersions.id, version), eq(schema.siteVersions.siteId, id)));
    return row ? Response.json({ ok: true, doc: row.doc }) : fail("That version no longer exists.", 404);
  }
  const versions = await db
    .select({ id: schema.siteVersions.id, label: schema.siteVersions.label, createdAt: schema.siteVersions.createdAt })
    .from(schema.siteVersions)
    .where(eq(schema.siteVersions.siteId, id))
    .orderBy(desc(schema.siteVersions.createdAt));
  return Response.json({ ok: true, versions });
}
