"use server";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { FormState } from "@/app/auth-actions";
import { auditWebsite } from "@/lib/audit";
import { hashSecret, hashToken, newToken, requireUser } from "@/lib/auth";
import { advanceStage, baseUrl, getBusiness, getSettings, getSite, isUuid, logActivity, SETTINGS, STAGE_LABEL, today } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { STAGES, type Stage } from "@/lib/db/schema";
import { cleanUrl } from "@/lib/discovery/directory";
import { addDays } from "@/lib/dates";
import { startLaunch } from "@/lib/clients";
import { emailFooter } from "@/lib/outreach";
import { scoreBusiness } from "@/lib/scoring";

const refresh = () => revalidatePath("/", "layout");
const text = (max: number) => z.string().trim().max(max).transform((v) => v || null);
const money = z.string().trim().transform((v, ctx) => {
  const n = Number(v.replace(/[$,\s]/g, ""));
  if (!v) return null;
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) {
    ctx.addIssue({ code: "custom", message: "Enter prices as plain numbers" });
    return null;
  }
  return Math.round(n);
});
const day = z.string().trim().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Enter a valid date").transform((v) => v || null);

export async function setStage(id: string, stage: Stage) {
  const user = await requireUser();
  const b = await getBusiness(id);
  if (!b || !STAGES.includes(stage) || b.stage === stage) return;
  await (await getDb()).update(schema.businesses).set({ stage, updatedAt: new Date() }).where(eq(schema.businesses.id, id));
  if (stage === "client") await startLaunch(id);
  await logActivity({ businessId: id, userId: user.id, kind: "stage", body: `${STAGE_LABEL[b.stage]} to ${STAGE_LABEL[stage]}` });
  refresh();
}

const details = z.object({
  name: z.string().trim().min(1, "Enter the business name").max(200),
  category: text(100),
  phone: text(40),
  email: text(200),
  website: text(500),
  licenseNo: z.string().trim().max(20).transform((v) => v.replace(/\D/g, "")).optional(),
  address: text(300),
  city: text(100),
  region: text(40),
  postcode: text(20),
  contactName: text(120),
  contactRole: text(120),
  details: text(5000),
});

export async function saveDetails(id: string, _: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const b = await getBusiness(id);
  if (!b) return { error: "That business no longer exists." };
  const parsed = details.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const website = cleanUrl(parsed.data.website);
  if (parsed.data.website && !website) return { error: "Enter a full website address, like example.com" };
  const typed = parsed.data.licenseNo;
  // Clearing a license is remembered, so matching doesn't put it back.
  const licenseNo = typed === undefined ? b.licenseNo : typed || (b.licenseNo === null ? null : "");
  const next = { ...parsed.data, website, licenseNo, websiteKnown: b.websiteKnown || !!website };
  // A different website makes the old check meaningless.
  const audit = website === b.website ? b.audit : null;
  const { score, reasons } = scoreBusiness({ ...b, ...next, audit });
  await (await getDb()).update(schema.businesses).set({ ...next, audit, auditedAt: audit ? b.auditedAt : null, score, scoreReasons: reasons, updatedAt: new Date() }).where(eq(schema.businesses.id, id));
  refresh();
  return { ok: "Saved" };
}

export async function addBusiness(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const name = String(form.get("name") ?? "").trim().slice(0, 200);
  const site = String(form.get("website") ?? "").trim();
  const website = cleanUrl(site);
  if (!name) return { error: "Enter the business name" };
  if (site && !website) return { error: "Enter a full website address, like example.com" };
  const [b] = await (await getDb()).insert(schema.businesses).values({ origin: "manual", name, website, phone: String(form.get("phone") ?? "").trim().slice(0, 40) || null, stage: "good_fit" }).returning();
  refresh();
  redirect(`/businesses/${b.id}`);
}

/** For businesses from the license list, once someone has searched and found nothing. */
export async function confirmNoWebsite(id: string) {
  await requireUser();
  const b = await getBusiness(id);
  if (!b || b.website) return;
  const audit = await auditWebsite({ ...b, websiteKnown: true });
  const { score, reasons } = scoreBusiness({ ...b, audit });
  await (await getDb()).update(schema.businesses).set({ websiteKnown: true, audit, score, scoreReasons: reasons, auditedAt: new Date(), updatedAt: new Date() }).where(eq(schema.businesses.id, id));
  refresh();
}

export async function deleteBusiness(id: string) {
  await requireUser();
  if (isUuid(id)) await (await getDb()).delete(schema.businesses).where(eq(schema.businesses.id, id));
  refresh();
  redirect("/businesses");
}

export async function addNote(id: string, form: FormData) {
  const user = await requireUser();
  const body = String(form.get("body") ?? "").trim().slice(0, 10_000);
  if (!body || !(await getBusiness(id))) return;
  await logActivity({ businessId: id, userId: user.id, kind: "note", body });
  refresh();
}

export async function deleteNote(noteId: string) {
  await requireUser();
  if (isUuid(noteId)) await (await getDb()).delete(schema.activities).where(and(eq(schema.activities.id, noteId), eq(schema.activities.kind, "note")));
  refresh();
}

export async function setFollowUp(id: string, date: string, note: string) {
  await requireUser();
  const parsed = day.safeParse(date);
  if (!parsed.success || !isUuid(id)) return;
  const followUpNote = parsed.data ? note.trim().slice(0, 300) || null : null;
  await (await getDb()).update(schema.businesses).set({ followUpOn: parsed.data, followUpNote, updatedAt: new Date() }).where(eq(schema.businesses.id, id));
  refresh();
}

/** Ticks off a reminder, or pushes it back by `days` with its note kept. */
export async function finishFollowUp(id: string, days: number | null) {
  const user = await requireUser();
  const b = await getBusiness(id);
  if (!b?.followUpOn) return;
  const db = await getDb();
  if (days && days > 0 && days <= 365) {
    await db.update(schema.businesses).set({ followUpOn: addDays(today(), Math.round(days)) }).where(eq(schema.businesses.id, id));
  } else {
    await db.update(schema.businesses).set({ followUpOn: null, followUpNote: null }).where(eq(schema.businesses.id, id));
    await logActivity({ businessId: id, userId: user.id, kind: "done", body: `Done: ${b.followUpNote || "Followed up"}` });
  }
  refresh();
}

export async function setDoNotContact(id: string, value: boolean) {
  const user = await requireUser();
  if (!(await getBusiness(id))) return;
  await (await getDb()).update(schema.businesses).set({ doNotContact: value, followUpOn: null, followUpNote: null, updatedAt: new Date() }).where(eq(schema.businesses.id, id));
  await logActivity({ businessId: id, userId: user.id, kind: "optout", body: value ? "Marked do not contact" : "Removed the do not contact mark" });
  refresh();
}

/**
 * Checks an email may go out and returns the finished text, with the legally
 * required footer. The team sends it from their own mailbox.
 */
export async function prepareEmail(id: string, subject: string, body: string): Promise<{ error: string } | { to: string; subject: string; body: string }> {
  await requireUser();
  const b = await getBusiness(id);
  if (!b) return { error: "That business no longer exists." };
  if (b.doNotContact) return { error: "This business asked not to be contacted." };
  if (!b.email) return { error: "Add an email address for this business first." };
  if (!subject.trim() || !body.trim()) return { error: "Write a subject and a message first." };
  if (body.includes("[LINK]")) return { error: "Replace [LINK] with a sample link before sending." };
  const { companyName, postalAddress } = await getSettings();
  if (!postalAddress) return { error: "Add your mailing address in Settings first. US law requires it on every sales email." };
  const db = await getDb();
  let token = b.optOutToken;
  if (!token) {
    token = newToken(18);
    await db.update(schema.businesses).set({ optOutToken: token }).where(eq(schema.businesses.id, id));
  }
  return { to: b.email, subject: subject.trim().slice(0, 200), body: `${body.trim().slice(0, 10_000)}\n\n${emailFooter({ company: companyName, postalAddress, optOutUrl: `${baseUrl()}/o/${token}` })}` };
}

const CHANNELS = { email: "Emailed", phone: "Called", visit: "Visited", social: "Messaged on social media" } as const;

export async function logOutreach(id: string, input: { channel: keyof typeof CHANNELS; subject?: string; body: string; followUpDays: number | null }) {
  const user = await requireUser();
  const b = await getBusiness(id);
  const label = Object.hasOwn(CHANNELS, input.channel) ? CHANNELS[input.channel] : null;
  if (!b || !label || b.doNotContact) return;
  const body = String(input.body).trim().slice(0, 12_000);
  const subject = input.subject?.slice(0, 200) ?? null;
  const db = await getDb();
  await db.insert(schema.outreach).values({ businessId: id, userId: user.id, channel: input.channel, subject, body, status: "sent", sentAt: new Date() });
  await logActivity({ businessId: id, userId: user.id, kind: "outreach", body: `${label}${subject ? `: ${subject}` : ""}${body ? `\n\n${body}` : ""}` });
  await advanceStage(id, "contacted", ["found", "good_fit"]);
  if (input.followUpDays && input.followUpDays > 0 && input.followUpDays <= 365) {
    const last = input.channel === "phone" ? "See if they've thought about it" : "Check if they got your message";
    await db.update(schema.businesses).set({ followUpOn: addDays(today(), input.followUpDays), followUpNote: last }).where(eq(schema.businesses.id, id));
  }
  refresh();
}

export async function setInquiryStatus(id: string, status: "new" | "handled" | "spam") {
  await requireUser();
  if (!isUuid(id) || !["new", "handled", "spam"].includes(status)) return;
  await (await getDb()).update(schema.inquiries).set({ status }).where(eq(schema.inquiries.id, id));
  refresh();
}

/** Opens a client record from an inquiry, or links it to one we already have. */
export async function inquiryToBusiness(id: string, existingId?: string) {
  const user = await requireUser();
  if (!isUuid(id)) return;
  const db = await getDb();
  const [q] = await db.select().from(schema.inquiries).where(eq(schema.inquiries.id, id));
  if (!q) return;
  if (q.businessId) redirect(`/businesses/${q.businessId}`);
  let businessId = existingId && (await getBusiness(existingId)) ? existingId : null;
  if (!businessId) {
    const [b] = await db
      .insert(schema.businesses)
      .values({ origin: "inquiry", name: q.businessName || q.name, contactName: q.name, email: q.email, phone: q.phone, website: q.website, stage: "talking" })
      .returning();
    businessId = b.id;
  } else {
    await advanceStage(businessId, "talking", ["found", "good_fit", "contacted", "lost", "not_a_fit"]);
  }
  await db.update(schema.inquiries).set({ businessId, status: "handled" }).where(eq(schema.inquiries.id, id));
  const extra = [q.service && `Wants: ${q.service}`, q.budget && `Budget: ${q.budget}`].filter(Boolean).join("\n");
  await logActivity({ businessId, userId: user.id, kind: "inquiry", body: `Inquiry from ${q.name} (${q.email})\n\n${q.message}${extra ? `\n\n${extra}` : ""}` });
  refresh();
  redirect(`/businesses/${businessId}`);
}

export async function createShare(siteId: string, input: { days: number; passcode: string }): Promise<{ error: string } | { url: string }> {
  const user = await requireUser();
  const site = await getSite(siteId);
  if (!site) return { error: "That site no longer exists." };
  const passcode = input.passcode.trim();
  if (passcode && (passcode.length < 4 || passcode.length > 60)) return { error: "Use 4 to 60 characters for the passcode." };
  const days = Math.min(90, Math.max(1, Math.round(input.days) || 14));
  const token = newToken(24);
  await (await getDb()).insert(schema.shares).values({ siteId, token, passcodeHash: passcode ? await hashSecret(passcode) : null, expiresAt: new Date(Date.now() + days * 86_400_000) });
  await logActivity({ businessId: site.businessId, userId: user.id, kind: "share", body: `Created a private link that works for ${days} days${passcode ? ", with a passcode" : ""}` });
  refresh();
  return { url: `${baseUrl()}/s/${token}` };
}

export async function revokeShare(shareId: string) {
  await requireUser();
  if (isUuid(shareId)) await (await getDb()).update(schema.shares).set({ revokedAt: new Date() }).where(eq(schema.shares.id, shareId));
  refresh();
}

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const db = await getDb();
  for (const key of Object.keys(SETTINGS)) {
    if (!form.has(key)) continue;
    const value = String(form.get(key)).trim().slice(0, key === "proposalTerms" || key === "launchSteps" ? 8000 : 300);
    await db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } });
  }
  refresh();
  return { ok: "Saved" };
}

export async function inviteTeammate(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const email = z.email().safeParse(String(form.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "Enter a valid email address" };
  const db = await getDb();
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email.data));
  if (taken) return { error: "They already have an account." };
  const token = newToken();
  await db.insert(schema.invites).values({ tokenHash: hashToken(token), email: email.data, expiresAt: new Date(Date.now() + 3 * 86_400_000) });
  return { ok: `${baseUrl()}/join/${token}` };
}
