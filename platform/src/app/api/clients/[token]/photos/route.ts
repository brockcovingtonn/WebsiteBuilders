import { fail } from "@/lib/api";
import { allow } from "@/lib/auth";
import { mainSite, openClient } from "@/lib/clients";
import { getDb, schema } from "@/lib/db";
import { sniffImage } from "@/lib/site/gather";

const MAX = 5_000_000;

/** A picture from the client's own page. The request body is the file itself. */
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const b = await openClient((await ctx.params).token);
  const site = b && (await mainSite(b.id));
  if (!site) return fail("This page isn't available any more.", 404);
  if (!req.headers.get("content-type")?.startsWith("image/")) return fail("Choose an image file.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return fail("Photos can be up to 5 MB.", 413);
  if (!(await allow(`photos:${b.id}`, 40, 60 * 24))) return fail("That's a lot of photos for one day. Please send the rest tomorrow.", 429);
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > MAX) return fail("Photos can be up to 5 MB.", 413);
  const mime = sniffImage(bytes);
  if (!mime) return fail("That file isn't an image we can use. Try JPG or PNG.", 415);
  const name = `From the client: ${new URL(req.url).searchParams.get("name") || "photo"}`.slice(0, 120);
  const [row] = await (await getDb()).insert(schema.assets).values({ siteId: site.id, name, mime, bytes }).returning({ id: schema.assets.id });
  return Response.json({ ok: true, id: row.id });
}
