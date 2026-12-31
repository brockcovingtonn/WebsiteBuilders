import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { aiReady, draftEmail } from "@/lib/ai";
import { fail, signedIn } from "@/lib/api";
import { getBusiness, getSettings } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { templateEmail } from "@/lib/outreach";

export const POST = signedIn(z.object({}), async (_, { id }: { id: string }, user) => {
  const b = await getBusiness(id);
  if (!b) return fail("That business no longer exists.", 404);
  if (b.doNotContact) return fail("This business asked not to be contacted.", 409);
  const db = await getDb();
  const [{ companyName }, site, notes] = await Promise.all([
    getSettings(),
    db.select({ id: schema.sites.id }).from(schema.sites).where(eq(schema.sites.businessId, id)).limit(1),
    db.select({ body: schema.activities.body }).from(schema.activities).where(and(eq(schema.activities.businessId, id), eq(schema.activities.kind, "note"))).orderBy(desc(schema.activities.createdAt)).limit(10),
  ]);
  const opts = { business: b, audit: b.audit, sender: user.name, company: companyName, hasSample: site.length > 0 };
  const draft = aiReady() ? await draftEmail({ ...opts, notes: notes.map((n) => n.body) }) : templateEmail(opts);
  return Response.json({ ok: true, ...draft });
});
