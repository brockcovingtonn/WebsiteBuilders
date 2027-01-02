import { eq } from "drizzle-orm";
import { isUuid } from "@/lib/data";
import { getDb, schema } from "@/lib/db";

/** Site images. IDs are random, so a file can only be opened by someone who was shown the page it is on. */
export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const [file] = isUuid(id) ? await (await getDb()).select().from(schema.assets).where(eq(schema.assets.id, id)) : [];
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.mime,
      "Cache-Control": "private, max-age=31536000, immutable",
      // SVG files can contain scripts; this stops them running if opened directly.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
