"use server";
import { and, eq, isNotNull, max, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import type { FormState } from "@/app/auth-actions";
import { newToken, requireUser } from "@/lib/auth";
import { cleanDomain } from "@/lib/care";
import { startLaunch } from "@/lib/clients";
import { getBusiness, getSite, isUuid, logActivity, today } from "@/lib/data";
import { addYears, dayOf } from "@/lib/dates";
import { getDb, schema } from "@/lib/db";
import type { RequestStatus } from "@/lib/db/schema";
import { addVersion } from "@/lib/sites";

const { businesses, launchSteps, requests, sites } = schema;
const refresh = () => revalidatePath("/", "layout");

export async function beginLaunch(businessId: string) {
  await requireUser();
  if (await getBusiness(businessId)) await startLaunch(businessId);
  refresh();
}

export async function tickStep(stepId: string, done: boolean) {
  await requireUser();
  if (isUuid(stepId)) await (await getDb()).update(launchSteps).set({ doneAt: done ? new Date() : null }).where(eq(launchSteps.id, stepId));
  refresh();
}

export async function addStep(businessId: string, form: FormData) {
  await requireUser();
  const text = String(form.get("text") ?? "").trim().slice(0, 300);
  if (!text || !(await getBusiness(businessId))) return;
  const db = await getDb();
  const [last] = await db.select({ n: max(launchSteps.position) }).from(launchSteps).where(eq(launchSteps.businessId, businessId));
  await db.insert(launchSteps).values({ businessId, position: (last.n ?? -1) + 1, text, forClient: form.get("forClient") === "on" }).onConflictDoNothing();
  refresh();
}

export async function removeStep(stepId: string) {
  await requireUser();
  if (isUuid(stepId)) await (await getDb()).delete(launchSteps).where(eq(launchSteps.id, stepId));
  refresh();
}

/** Shows the site's current version to the public. A business has one live site, so any other comes down. */
export async function goLive(siteId: string) {
  const user = await requireUser();
  const site = await getSite(siteId);
  if (!site) return;
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(sites).set({ liveDoc: null, liveRevision: null, liveAt: null }).where(and(eq(sites.businessId, site.businessId), ne(sites.id, siteId)));
    await tx.update(sites).set({ liveDoc: site.doc, liveRevision: site.revision, liveAt: new Date() }).where(eq(sites.id, siteId));
  });
  await addVersion(siteId, `Live from ${dayOf(today())}`, site.doc);
  await logActivity({ businessId: site.businessId, userId: user.id, kind: "site", body: site.liveAt ? "Updated the live site" : "Put the site live" });
  refresh();
}

export async function takeDown(siteId: string) {
  const user = await requireUser();
  const site = await getSite(siteId);
  if (!site?.liveAt) return;
  await (await getDb()).update(sites).set({ liveDoc: null, liveRevision: null, liveAt: null }).where(eq(sites.id, siteId));
  await logActivity({ businessId: site.businessId, userId: user.id, kind: "site", body: "Took the site down" });
  refresh();
}

/** Plan, fees, domain and renewal dates. */
export async function savePlan(businessId: string, _: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const b = await getBusiness(businessId);
  if (!b) return { error: "That business no longer exists." };
  const text = (k: string) => String(form.get(k) ?? "").trim();
  const money = (k: string) => (text(k) ? Math.round(Number(text(k).replace(/[$,\s]/g, ""))) : null);
  const date = (k: string) => text(k) || null;
  const [setupFee, monthlyFee, renewalDate, domainRenewsOn] = [money("setupFee"), money("monthlyFee"), date("renewalDate"), date("domainRenewsOn")];
  if ([setupFee, monthlyFee].some((n) => n !== null && !(n >= 0 && n <= 10_000_000))) return { error: "Enter prices as plain numbers" };
  if ([renewalDate, domainRenewsOn].some((d) => d && !/^20\d\d-\d\d-\d\d$/.test(d))) return { error: "Enter a valid date" };
  const domain = text("domain") ? cleanDomain(text("domain")) : null;
  if (text("domain") && !domain) return { error: "Enter their web address like example.com" };
  const db = await getDb();
  if (domain) {
    const [other] = await db.select({ name: businesses.name }).from(businesses).where(and(eq(businesses.domain, domain), ne(businesses.id, businessId)));
    if (other) return { error: `${other.name} already uses ${domain}.` };
  }
  await db.update(businesses).set({ plan: text("plan").slice(0, 100) || null, setupFee, monthlyFee, renewalDate, domainRenewsOn, domain, ...(domain !== b.domain && { domainSeenAt: null }), updatedAt: new Date() }).where(eq(businesses.id, businessId));
  refresh();
  return { ok: "Saved" };
}

/** Moves a renewal on by a year from the date it was due, so paying late doesn't shift it. */
export async function renewed(businessId: string, kind: "plan" | "domain") {
  const user = await requireUser();
  const b = await getBusiness(businessId);
  const due = kind === "plan" ? b?.renewalDate : b?.domainRenewsOn;
  if (!b || !due) return;
  const column = kind === "plan" ? "renewalDate" : "domainRenewsOn";
  const next = addYears(due, 1);
  // Matching the old date means two clicks can't add two years.
  const done = await (await getDb()).update(businesses).set({ [column]: next }).where(and(eq(businesses.id, businessId), eq(businesses[column], due))).returning({ id: businesses.id });
  if (done.length) await logActivity({ businessId, userId: user.id, kind: "done", body: `${kind === "plan" ? "Plan" : "Web address"} renewed until ${dayOf(next)}` });
  refresh();
}

/** Turns the client's page on, or swaps its link so the old one stops working. */
export async function newClientLink(businessId: string) {
  const user = await requireUser();
  const b = await getBusiness(businessId);
  if (b?.stage !== "client") return;
  await (await getDb()).update(businesses).set({ clientToken: newToken(24) }).where(eq(businesses.id, businessId));
  await logActivity({ businessId, userId: user.id, kind: "share", body: b.clientToken ? "Replaced the link to their client page" : "Turned on their client page" });
  refresh();
}

export async function closeClientPage(businessId: string) {
  const user = await requireUser();
  if (!isUuid(businessId)) return;
  const done = await (await getDb()).update(businesses).set({ clientToken: null }).where(and(eq(businesses.id, businessId), isNotNull(businesses.clientToken))).returning({ id: businesses.id });
  if (done.length) await logActivity({ businessId, userId: user.id, kind: "share", body: "Turned off their client page" });
  refresh();
}

const SAID: Record<RequestStatus, string> = { new: "Reopened a change request", doing: "Started on a change request", done: "Finished a change request", declined: "Said no to a change request" };

export async function answerRequest(requestId: string, status: RequestStatus, reply: string) {
  const user = await requireUser();
  if (!isUuid(requestId) || !Object.hasOwn(SAID, status)) return;
  const text = reply.trim().slice(0, 2000) || null;
  const [r] = await (await getDb()).update(requests).set({ status, reply: text, closedAt: status === "done" || status === "declined" ? new Date() : null }).where(eq(requests.id, requestId)).returning();
  if (r) await logActivity({ businessId: r.businessId, userId: user.id, kind: "done", body: `${SAID[status]}: ${r.body.slice(0, 200)}${text ? `\n\nWe said: ${text}` : ""}` });
  refresh();
}

/** For changes that came by phone or text, so they're tracked with the rest. */
export async function addRequest(businessId: string, form: FormData) {
  const user = await requireUser();
  const body = String(form.get("body") ?? "").trim().slice(0, 4000);
  if (!body || !(await getBusiness(businessId))) return;
  await (await getDb()).insert(requests).values({ businessId, body });
  await logActivity({ businessId, userId: user.id, kind: "note", body: `Added a change request: ${body}` });
  refresh();
}
