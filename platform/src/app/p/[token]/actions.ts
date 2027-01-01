"use server";
import { and, eq, gte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/app/auth-actions";
import { startLaunch } from "@/lib/clients";
import { allow } from "@/lib/auth";
import { logActivity, STAGE_LABEL, today } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { priceLine, totals } from "@/lib/proposal";
import { openProposal } from "@/lib/proposals";

const { proposals, businesses } = schema;
const ENDED = { error: "This proposal changed or ended since you opened it. Reload the page to see the latest." };

export async function answerProposal(token: string, revision: number, answer: "accepted" | "declined", _: FormState, form: FormData): Promise<FormState> {
  const found = await openProposal(token);
  if (!found || found.proposal.status !== "sent") return ENDED;
  const { proposal: p, business } = found;
  if (!(await allow(`proposal:${p.id}`, 20, 60))) return { error: "Too many tries. Please try again in an hour." };
  const name = String(form.get("name") ?? "").trim().slice(0, 120);
  const reason = String(form.get("reason") ?? "").trim().slice(0, 4000);
  if (answer === "accepted" && name.length < 2) return { error: "Type your full name to accept." };
  if (answer === "accepted" && !form.get("agree")) return { error: "Tick the box to confirm you can accept this for the business." };

  const { once, month } = totals(p.items);
  const db = await getDb();
  const done = await db.transaction(async (tx) => {
    // Only the version they read, only once, and only while it's open.
    const [row] = await tx
      .update(proposals)
      .set({ status: answer, answeredAt: new Date(), answeredBy: name || null })
      .where(and(eq(proposals.id, p.id), eq(proposals.status, "sent"), eq(proposals.revision, revision), gte(proposals.validUntil, today())))
      .returning({ id: proposals.id });
    if (!row) return false;
    const now = { followUpOn: today(), updatedAt: new Date() };
    await tx
      .update(businesses)
      .set(answer === "accepted" ? { ...now, stage: "client", setupFee: once, monthlyFee: month, followUpNote: "They said yes. Send the agreement and first invoice" } : { ...now, followUpNote: "They turned the proposal down. Ask what would change that" })
      .where(eq(businesses.id, business.id));
    return true;
  });
  if (!done) return ENDED;
  if (answer === "accepted") await startLaunch(business.id);
  await logActivity({
    businessId: business.id,
    kind: "feedback",
    body: answer === "accepted" ? `${name} accepted the proposal: ${p.title}. ${priceLine({ once, month })}.\nMoved to ${STAGE_LABEL.client}.` : `Turned down the proposal: ${p.title}${reason ? `\n\n${reason}` : ""}`,
  });
  revalidatePath(`/p/${token}`);
  return { ok: "Thank you" };
}
