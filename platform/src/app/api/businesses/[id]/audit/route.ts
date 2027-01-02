import { eq } from "drizzle-orm";
import { z } from "zod";
import { fail, signedIn } from "@/lib/api";
import { auditWebsite } from "@/lib/audit";
import { getBusiness } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { CONTRACTOR } from "@/lib/discovery/licenses";
import { scoreBusiness } from "@/lib/scoring";

export const POST = signedIn(z.object({}), async (_, { id }: { id: string }) => {
  const b = await getBusiness(id);
  if (!b) return fail("That business no longer exists.", 404);
  const audit = await auditWebsite({ ...b, contractor: !!b.licenseNo || (b.region === "CA" && CONTRACTOR.test(b.category ?? "")) });
  const { score, reasons } = scoreBusiness({ ...b, audit });
  await (await getDb()).update(schema.businesses).set({ audit, score, scoreReasons: reasons, auditedAt: new Date() }).where(eq(schema.businesses.id, id));
  return Response.json({ ok: true, state: audit.state, score });
});
