import { fail } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { getSite } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { sniffImage } from "@/lib/site/gather";

const MAX = 5_000_000;

/** The request body is the image file itself. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return fail("Your session ended. Sign in again.", 401);
  if (!req.headers.get("content-type")?.startsWith("image/")) return fail("Choose an image file.", 415);
  if (Number(req.headers.get("content-length") ?? 0) > MAX) return fail("Images can be up to 5 MB.", 413);
  const site = await getSite((await ctx.params).id);
  if (!site) return fail("That site no longer exists.", 404);
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > MAX) return fail("Images can be up to 5 MB.", 413);
  const mime = sniffImage(bytes);
  if (!mime) return fail("That file isn't an image we can use. Try JPG, PNG or WebP.", 415);
  const name = (new URL(req.url).searchParams.get("name") || "image").slice(0, 120);
  const [row] = await (await getDb()).insert(schema.assets).values({ siteId: site.id, name, mime, bytes }).returning({ id: schema.assets.id });
  return Response.json({ ok: true, src: `/files/${row.id}`, name });
}
