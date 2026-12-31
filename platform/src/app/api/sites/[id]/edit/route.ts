import { z } from "zod";
import { editSite } from "@/lib/ai";
import { fail, signedIn } from "@/lib/api";
import { getSite, siteImages } from "@/lib/data";
import { addVersion, saveSite } from "@/lib/sites";

export const maxDuration = 300;

export const POST = signedIn(
  z.object({ instruction: z.string().trim().min(2).max(6000), sectionId: z.string().max(60).nullable(), best: z.boolean() }),
  async ({ instruction, sectionId, best }, { id }: { id: string }) => {
    const site = await getSite(id);
    if (!site) return fail("That site no longer exists.", 404);
    const { doc, summary } = await editSite({ doc: site.doc, instruction, sectionId, best, images: await siteImages(id) });
    const revision = await saveSite(id, doc, site.revision);
    if (!revision) return fail("The site was edited while the AI was working, so its change wasn't applied. Try again.", 409);
    await addVersion(id, `AI: ${instruction}`, doc);
    return Response.json({ ok: true, doc, revision, summary });
  },
);
