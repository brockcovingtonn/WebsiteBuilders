"use server";
import { and, eq, inArray, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { newToken, requireUser } from "@/lib/auth";
import { advanceStage, getBusiness, getSettings, logActivity, today } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { getDb, schema } from "@/lib/db";
import { notReady, packageSchema, priceLine, proposalEditSchema, startingItems, totals, type Package, type ProposalEdit } from "@/lib/proposal";
import { getPackages, getProposal, proposalUrl } from "@/lib/proposals";

const { proposals, settings } = schema;
const refresh = () => revalidatePath("/", "layout");
type Result = { ok: true; revision: number } | { ok: false; error: string };
const GONE = { ok: false, error: "This proposal was changed somewhere else. Reload the page to see it." } as const;

export async function createProposal(businessId: string, packageIndex: number | null) {
  await requireUser();
  const b = await getBusiness(businessId);
  if (!b) return;
  const [packages, { proposalTerms }] = await Promise.all([getPackages(), getSettings()]);
  const pack = packageIndex === null ? null : (packages[packageIndex] ?? null);
  const first = b.contactName?.split(" ")[0];
  const [p] = await (await getDb())
    .insert(proposals)
    .values({
      businessId,
      token: newToken(24),
      title: `A new website for ${b.name}`.slice(0, 200),
      intro: `${first ? `Hi ${first}, here` : "Here"} is what we would do for ${b.name}, and what it costs.`,
      items: startingItems(pack),
      terms: proposalTerms,
      validUntil: addDays(today(), 30),
    })
    .returning();
  refresh();
  redirect(`/proposals/${p.id}`);
}

export async function saveProposal(id: string, revision: number, input: ProposalEdit): Promise<Result> {
  await requireUser();
  const parsed = proposalEditSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await getProposal(id))) return { ok: false, error: "This proposal no longer exists." };
  const [row] = await (await getDb())
    .update(proposals)
    .set({ ...parsed.data, revision: revision + 1 })
    .where(and(eq(proposals.id, id), eq(proposals.revision, revision), eq(proposals.status, "draft")))
    .returning({ revision: proposals.revision });
  if (!row) return GONE;
  refresh();
  return { ok: true, revision: row.revision };
}

/** Opens the client's link. Any earlier proposal to the same business is withdrawn, so only one can be accepted. */
export async function sendProposal(id: string, revision: number): Promise<Result> {
  const user = await requireUser();
  const p = await getProposal(id);
  if (!p) return { ok: false, error: "This proposal no longer exists." };
  const missing = notReady(p, today());
  if (missing) return { ok: false, error: missing };
  const db = await getDb();
  const sent = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(proposals)
      .set({ status: "sent", sentAt: new Date(), views: 0, lastViewedAt: null, answeredAt: null, answeredBy: null })
      .where(and(eq(proposals.id, id), eq(proposals.revision, revision), eq(proposals.status, "draft")))
      .returning({ revision: proposals.revision });
    if (row) await tx.update(proposals).set({ status: "withdrawn" }).where(and(eq(proposals.businessId, p.businessId), ne(proposals.id, id), inArray(proposals.status, ["sent", "declined"])));
    return row;
  });
  if (!sent) return GONE;
  await advanceStage(p.businessId, "proposal", ["found", "good_fit", "contacted", "talking", "lost"]);
  await logActivity({ businessId: p.businessId, userId: user.id, kind: "proposal", body: `Proposal ready to send: ${p.title}. ${priceLine(totals(p.items))}\n${proposalUrl(p.token)}` });
  refresh();
  return { ok: true, revision: sent.revision };
}

/** Takes a sent proposal back to a draft. The client's link stops working until it is sent again. */
export async function reviseProposal(id: string) {
  const user = await requireUser();
  const p = await getProposal(id);
  if (!p) return;
  const [row] = await (await getDb())
    .update(proposals)
    .set({ status: "draft", revision: p.revision + 1, ...(p.validUntil < today() ? { validUntil: addDays(today(), 30) } : {}) })
    .where(and(eq(proposals.id, id), eq(proposals.revision, p.revision), inArray(proposals.status, ["sent", "declined", "withdrawn"])))
    .returning({ id: proposals.id });
  if (row) await logActivity({ businessId: p.businessId, userId: user.id, kind: "proposal", body: `Took back the proposal to change it: ${p.title}` });
  refresh();
}

export async function deleteProposal(id: string) {
  await requireUser();
  const p = await getProposal(id);
  if (!p) return;
  // An accepted proposal is the record of what the client agreed to.
  await (await getDb()).delete(proposals).where(and(eq(proposals.id, id), ne(proposals.status, "accepted")));
  refresh();
  redirect(`/businesses/${p.businessId}`);
}

export async function savePackages(list: Package[]): Promise<{ error: string } | { ok: string }> {
  await requireUser();
  const parsed = z.array(packageSchema).max(12).safeParse(list);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const value = JSON.stringify(parsed.data);
  await (await getDb()).insert(settings).values({ key: "packages", value }).onConflictDoUpdate({ target: settings.key, set: { value } });
  refresh();
  return { ok: "Saved" };
}
