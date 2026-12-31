import { renderSite } from "@/lib/site/render";
import { isUnlocked, openShare } from "@/lib/shares";

/** The sample itself, shown inside the share page's frame. No scripts are allowed to run in it. */
export async function GET(_: Request, ctx: { params: Promise<{ token: string }> }) {
  const found = await openShare((await ctx.params).token);
  if (!found || !(await isUnlocked(found.share))) return new Response("This link isn't available.", { status: 404 });
  return new Response(renderSite(found.site.doc), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    },
  });
}
