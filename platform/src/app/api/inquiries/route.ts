import { z } from "zod";
import { allow, clientIp } from "@/lib/auth";
import { cleanUrl } from "@/lib/discovery/directory";
import { getDb, schema } from "@/lib/db";

/** Public endpoint for the website's contact form. The contract is described in the README. */
const optional = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`).optional().transform((v) => v || null);

const inquiry = z.object({
  name: z.string({ error: "Enter your name" }).trim().min(1, "Enter your name").max(120, "Keep this under 120 characters"),
  email: z.string({ error: "Enter your email address" }).trim().max(200, "Enter a valid email address").pipe(z.email("Enter a valid email address")),
  message: z.string({ error: "Tell us what you need" }).trim().min(1, "Tell us what you need").max(5000, "Keep this under 5,000 characters"),
  phone: optional(40),
  businessName: optional(200),
  website: optional(500),
  service: optional(200),
  budget: optional(100),
  source: optional(60),
  page: optional(500),
  fax: z.string().optional(),
});

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = (process.env.WEBSITE_ORIGINS ?? "http://localhost:3000").split(",").map((s) => s.trim().replace(/\/+$/, ""));
  return origin && allowed.includes(origin)
    ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400", Vary: "Origin" }
    : { Vary: "Origin" };
}

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: cors(req) });
}

export async function POST(req: Request) {
  const headers = cors(req);
  const reply = (body: object, status: number) => Response.json(body, { status, headers });
  if (Number(req.headers.get("content-length") ?? 0) > 50_000) return reply({ ok: false, error: "That message is too long." }, 413);

  const parsed = inquiry.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return reply({ ok: false, errors }, 422);
  }
  const { fax, website, ...fields } = parsed.data;
  // Bots fill the hidden field. Answer normally so they don't learn from it.
  if (fax) return reply({ ok: true }, 201);

  if (!(await allow(`inquiry:${await clientIp()}`, 5, 60)) || !(await allow("inquiry:all", 200, 60))) {
    return reply({ ok: false, error: "Too many messages from this connection. Please try again in an hour." }, 429);
  }
  await (await getDb()).insert(schema.inquiries).values({ ...fields, website: cleanUrl(website) });
  return reply({ ok: true }, 201);
}
