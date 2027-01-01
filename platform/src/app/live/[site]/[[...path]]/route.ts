import { DOMAIN_HEADER } from "@/lib/care";
import { liveSite, markSeen } from "@/lib/clients";
import { renderSite } from "@/lib/site/render";

const text = (body: string, type = "text/plain", status = 200) => new Response(body, { status, headers: { "Content-Type": `${type}; charset=utf-8` } });

/** A client's live site, by its ID on our address or through their own domain (see proxy.ts). */
export async function GET(req: Request, ctx: { params: Promise<{ site: string; path?: string[] }> }) {
  const { site: key, path = [] } = await ctx.params;
  const site = await liveSite(key.toLowerCase());
  if (!site) return text("There's no website at this address.", "text/plain", 404);
  // Search engines only see it on the client's own domain, never on ours.
  const own = !!site.domain && req.headers.get(DOMAIN_HEADER) === site.domain;
  const url = own ? `https://${site.domain}/` : undefined;
  const page = path.join("/");
  if (page === "robots.txt") return text(own ? `User-agent: *\nAllow: /\nSitemap: ${url}sitemap.xml\n` : "User-agent: *\nDisallow: /\n");
  if (page === "sitemap.xml" && own) return text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url}</loc><lastmod>${site.liveAt!.toISOString().slice(0, 10)}</lastmod></url></urlset>`, "application/xml");
  // Links to pages of an old site land on the new one.
  if (page) return /\.\w{2,5}$/.test(page) && !/\.(html?|php|aspx?)$/i.test(page) ? text("Not found", "text/plain", 404) : new Response(null, { status: 302, headers: { Location: own ? "/" : `/live/${key}` } });
  if (own) await markSeen(site);
  return new Response(renderSite(site.doc, { index: own, url }), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-cache",
      "X-Robots-Tag": own ? "all" : "noindex, nofollow",
      "Content-Security-Policy": "default-src 'none'; img-src 'self' https: data:; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    },
  });
}
