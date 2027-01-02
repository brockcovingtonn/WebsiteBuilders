import "server-only";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { baseUrl, isUuid } from "./data";
import { getDb, schema } from "./db";
import { packageSchema, type Package } from "./proposal";

const { proposals, businesses, settings, shares, sites } = schema;

export async function getProposal(id: string) {
  if (!isUuid(id)) return null;
  const [p] = await (await getDb()).select().from(proposals).where(eq(proposals.id, id));
  return p ?? null;
}

/** What a client may open. Drafts and withdrawn proposals look like they don't exist. */
export async function openProposal(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const [row] = await (await getDb())
    .select({ proposal: proposals, business: { id: businesses.id, name: businesses.name, stage: businesses.stage, clientToken: businesses.clientToken } })
    .from(proposals)
    .innerJoin(businesses, eq(businesses.id, proposals.businessId))
    .where(and(eq(proposals.token, token), inArray(proposals.status, ["sent", "accepted", "declined"])));
  return row ?? null;
}

export const proposalUrl = (token: string) => `${baseUrl()}/p/${token}`;

/** The proposal a client looking at their sample should be pointed to. */
export async function currentProposalToken(businessId: string) {
  const [p] = await (await getDb()).select({ token: proposals.token }).from(proposals).where(and(eq(proposals.businessId, businessId), inArray(proposals.status, ["sent", "accepted"]))).orderBy(desc(proposals.sentAt)).limit(1);
  return p?.token ?? null;
}

export async function currentShareToken(businessId: string) {
  const [s] = await (await getDb())
    .select({ token: shares.token })
    .from(shares)
    .innerJoin(sites, eq(sites.id, shares.siteId))
    .where(and(eq(sites.businessId, businessId), isNull(shares.revokedAt), gt(shares.expiresAt, new Date())))
    .orderBy(desc(shares.createdAt))
    .limit(1);
  return s?.token ?? null;
}

export async function getPackages(): Promise<Package[]> {
  const [row] = await (await getDb()).select().from(settings).where(eq(settings.key, "packages"));
  if (!row) return [];
  return z.array(packageSchema).catch([]).parse(JSON.parse(row.value));
}
