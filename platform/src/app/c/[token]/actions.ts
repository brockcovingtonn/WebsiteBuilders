"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { allow } from "@/lib/auth";
import { openClient, ownPhotos } from "@/lib/clients";
import { isUuid, logActivity } from "@/lib/data";
import { getDb, schema } from "@/lib/db";

const CLOSED = "This page isn't available any more. Ask us for a new link.";

export async function sendRequest(token: string, body: string, photos: string[]): Promise<{ error?: string }> {
  const b = await openClient(token);
  if (!b) return { error: CLOSED };
  const text = String(body).trim().slice(0, 4000);
  if (!text) return { error: "Tell us what you'd like changed." };
  if (!(await allow(`request:${b.id}`, 20, 60 * 24))) return { error: "That's a lot for one day. Please send the rest tomorrow." };
  const own = await ownPhotos(b.id, Array.isArray(photos) ? photos.map(String) : []);
  await (await getDb()).insert(schema.requests).values({ businessId: b.id, body: text, photos: own });
  await logActivity({ businessId: b.id, kind: "feedback", body: `Asked for a change: ${text}${own.length ? `\n${own.length} ${own.length === 1 ? "photo" : "photos"} attached` : ""}` });
  revalidatePath(`/c/${token}`);
  return {};
}

export async function finishStep(token: string, stepId: string): Promise<{ error?: string }> {
  const b = await openClient(token);
  if (!b || !isUuid(stepId)) return { error: CLOSED };
  const s = schema.launchSteps;
  // They can only tick their own steps; only the team can untick one.
  const [done] = await (await getDb()).update(s).set({ doneAt: new Date() }).where(and(eq(s.id, stepId), eq(s.businessId, b.id), eq(s.forClient, true), isNull(s.doneAt))).returning({ text: s.text });
  if (done) await logActivity({ businessId: b.id, kind: "feedback", body: `Finished a launch step: ${done.text}` });
  revalidatePath(`/c/${token}`);
  return {};
}
