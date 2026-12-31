"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/app/auth-actions";
import { allow, checkSecret } from "@/lib/auth";
import { advanceStage, logActivity } from "@/lib/data";
import { isUnlocked, openShare, passCookie, passProof } from "@/lib/shares";

export async function unlock(token: string, _: FormState, form: FormData): Promise<FormState> {
  const found = await openShare(token);
  if (!found?.share.passcodeHash) return { error: "This link isn't available any more." };
  if (!(await allow(`share:${found.share.id}`, 10, 15))) return { error: "Too many tries. Wait 15 minutes and try again." };
  if (!(await checkSecret(String(form.get("passcode") ?? "").trim().slice(0, 60), found.share.passcodeHash))) return { error: "That passcode isn't right." };
  (await cookies()).set(passCookie(found.share), passProof(found.share), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1", path: `/s/${token}`, expires: found.share.expiresAt });
  revalidatePath(`/s/${token}`);
  return null;
}

export async function sendFeedback(token: string, _: FormState, form: FormData): Promise<FormState> {
  const found = await openShare(token);
  if (!found || !(await isUnlocked(found.share))) return { error: "This link isn't available any more." };
  const text = String(form.get("feedback") ?? "").trim().slice(0, 4000);
  if (!text) return { error: "Write something first." };
  if (!(await allow(`feedback:${found.share.id}`, 10, 60))) return { error: "That's a lot of messages. Please try again in an hour." };
  await logActivity({ businessId: found.site.businessId, kind: "feedback", body: text });
  await advanceStage(found.site.businessId, "talking", ["found", "good_fit", "contacted"]);
  return { ok: "Thank you. We got your message and will be in touch." };
}
