import { fail } from "@/lib/api";
import { currentUser } from "@/lib/auth";
import { beginLoad, listState, runLoad } from "@/lib/discovery/contractors";
import { COUNTIES } from "@/lib/discovery/licenses";

export const dynamic = "force-dynamic";
export const maxDuration = 1800;

export async function GET() {
  if (!(await currentUser())) return fail("Your session ended. Sign in again.", 401);
  return Response.json({ ok: true, ...(await listState()) });
}

/** Starts loading the state's list in the background, or reads a file sent as the request body. */
export async function POST(req: Request) {
  if (!(await currentUser())) return fail("Your session ended. Sign in again.", 401);
  const file = req.headers.get("content-type") === "application/octet-stream";
  // Both types make a browser ask permission first, so other sites can't send this.
  if (!file && !req.headers.get("content-type")?.startsWith("application/json")) return fail("Expected a file.", 415);
  const counties = (new URL(req.url).searchParams.get("counties") ?? "").split(",");
  if (!file && !COUNTIES.some((c) => counties.includes(c))) return fail("Pick at least one county.", 422);
  const state = await beginLoad(counties);
  if (!state) return fail("The list is already loading.", 409);
  if (!file) {
    void runLoad(state).catch((e) => console.error(e));
    return Response.json({ ok: true }, { status: 202 });
  }
  if (!req.body) return fail("That file is empty.", 422);
  await runLoad(state, req.body);
  const after = await listState();
  return after.status === "ready" ? Response.json({ ok: true }) : fail(after.error ?? "The file couldn't be read.", 422);
}
