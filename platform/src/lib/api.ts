import "server-only";
import { z } from "zod";
import { currentUser } from "./auth";
import { AiProblem } from "./ai";

export const fail = (error: string, status = 400) => Response.json({ ok: false, error }, { status });

type User = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

/** Wraps a signed-in JSON endpoint: checks the session, validates the body, turns errors into messages. */
export function signedIn<T extends z.ZodType, P>(shape: T, run: (body: z.infer<T>, params: P, user: User) => Promise<Response>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    const user = await currentUser();
    if (!user) return fail("Your session ended. Sign in again.", 401);
    if (!req.headers.get("content-type")?.startsWith("application/json")) return fail("Expected JSON.", 415);
    const body = shape.safeParse(await req.json().catch(() => null));
    if (!body.success) return fail("That request wasn't valid. Reload the page and try again.", 422);
    try {
      return await run(body.data, await ctx.params, user);
    } catch (e) {
      if (e instanceof AiProblem) return fail(e.message, 502);
      console.error(e);
      return fail("Something went wrong on our side. Try again.", 500);
    }
  };
}
