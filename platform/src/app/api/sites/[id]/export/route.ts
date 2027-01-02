import { fail } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { getSite } from "@/lib/data";
import { renderSite } from "@/lib/site/render";
import { inlineImages } from "@/lib/sites";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return fail("Your session ended. Sign in again.", 401);
  const site = await getSite((await ctx.params).id);
  if (!site) return fail("That site no longer exists.", 404);
  const html = await inlineImages(renderSite(site.doc, { index: true }));
  const name = site.doc.businessName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "site";
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.html"` } });
}
