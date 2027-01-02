import { NextResponse, type NextRequest } from "next/server";
import { clientHost, DOMAIN_HEADER } from "@/lib/care";

/** A visit to a client's own domain shows their live site. Everything else on that domain is off limits. */
export function proxy(req: NextRequest) {
  const domain = clientHost(req.headers.get("host"), [process.env.APP_URL, process.env.RENDER_EXTERNAL_URL]);
  const path = req.nextUrl.pathname;
  const headers = new Headers(req.headers);
  headers.delete(DOMAIN_HEADER);
  if (!domain || (path.startsWith("/files/") && path.length === 43)) {
    // Search engines stay out of everything on our own address.
    return NextResponse.next({ request: { headers }, headers: { "X-Robots-Tag": "noindex, nofollow" } });
  }
  headers.set(DOMAIN_HEADER, domain);
  const url = req.nextUrl.clone();
  url.pathname = `/live/${domain}${path === "/" ? "" : path}`;
  url.search = "";
  return NextResponse.rewrite(url, { request: { headers } });
}

// API calls are left alone: passing through here would cut large uploads short.
export const config = { matcher: ["/((?!api/|_next/).*)"] };
