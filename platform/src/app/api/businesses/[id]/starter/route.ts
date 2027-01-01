import { randomUUID } from "node:crypto";
import { z } from "zod";
import { AiProblem, aiReady, composeSite } from "@/lib/ai";
import { fail, signedIn } from "@/lib/api";
import { advanceStage, getBusiness, logActivity } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { fetchPictures, gatherWebsite } from "@/lib/site/gather";
import { buildStarter } from "@/lib/site/starter";
import { tradeById } from "@/lib/site/trades";

export const maxDuration = 300;

export const POST = signedIn(z.object({ extra: z.string().max(20_000), useAi: z.boolean(), trade: z.string().max(40).optional() }), async ({ extra, useAi, trade }, { id }: { id: string }, user) => {
  const b = await getBusiness(id);
  if (!b) return fail("That business no longer exists.", 404);

  const { pages, problem } = b.website ? await gatherWebsite(b.website) : { pages: [], problem: null };
  const { logo, photos } = pages.length ? await fetchPictures(pages) : { logo: null, photos: [] };
  const files = [...(logo ? [logo] : []), ...photos].map((p) => ({ ...p, id: randomUUID() }));
  const src = (p: { url: string } | null) => (p ? `/files/${files.find((f) => f.url === p.url)!.id}` : "");
  const input = { business: b, pages, extra, logo: src(logo), photos: photos.map((p) => ({ src: src(p), alt: p.alt })), trade: tradeById(trade) ?? undefined };

  let doc = buildStarter(input);
  let note = problem;
  const withAi = useAi && aiReady();
  if (withAi) {
    try {
      doc = await composeSite(input);
    } catch (e) {
      if (!(e instanceof AiProblem)) throw e;
      // The plain version is still useful, so keep it and say what happened.
      note = [problem, `${e.message} This is the version built without AI.`].filter(Boolean).join(" ");
    }
  }
  if (extra && !withAi) doc.toConfirm.unshift(`Your pasted notes still need adding by hand: ${extra.slice(0, 300)}`);
  if (problem) doc.toConfirm.unshift(problem);

  const db = await getDb();
  const siteId = await db.transaction(async (tx) => {
    const [site] = await tx.insert(schema.sites).values({ businessId: id, name: `${b.name} sample`.slice(0, 200), doc }).returning();
    await tx.insert(schema.siteVersions).values({ siteId: site.id, label: "First draft", doc });
    const seen = new Set<string>();
    for (const f of files) {
      if (seen.has(f.id)) continue;
      seen.add(f.id);
      await tx.insert(schema.assets).values({ id: f.id, siteId: site.id, name: f.name, mime: f.mime, bytes: f.bytes });
    }
    return site.id;
  });
  await advanceStage(id, "good_fit", ["found"]);
  await logActivity({ businessId: id, userId: user.id, kind: "site", body: pages.length ? `Created a sample site from ${pages.length} page${pages.length > 1 ? "s" : ""} of their website` : "Created a sample site from their listing" });
  return Response.json({ ok: true, siteId, note });
});
