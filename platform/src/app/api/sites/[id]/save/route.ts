import { z } from "zod";
import { fail, signedIn } from "@/lib/api";
import { siteDocSchema } from "@/lib/site/doc";
import { addVersion, saveSite } from "@/lib/sites";
import { isUuid } from "@/lib/data";

export const POST = signedIn(
  z.object({ doc: siteDocSchema, revision: z.number().int(), version: z.string().max(200).optional() }),
  async ({ doc, revision, version }, { id }: { id: string }) => {
    if (!isUuid(id)) return fail("That site no longer exists.", 404);
    const next = await saveSite(id, doc, revision);
    if (!next) return fail("Someone else changed this site. Reload to get their version before editing.", 409);
    if (version) await addVersion(id, version, doc);
    return Response.json({ ok: true, revision: next });
  },
);
