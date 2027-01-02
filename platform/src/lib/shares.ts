import "server-only";
import { createHmac } from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "./db";
import type { Share } from "./db/schema";

export async function openShare(token: string) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ share: schema.shares, site: schema.sites })
    .from(schema.shares)
    .innerJoin(schema.sites, eq(schema.sites.id, schema.shares.siteId))
    .where(and(eq(schema.shares.token, token), isNull(schema.shares.revokedAt), gt(schema.shares.expiresAt, new Date())));
  return row ?? null;
}

/** Proof that a visitor entered this link's passcode. Changes if the passcode does. */
export const passProof = (s: Share) => createHmac("sha256", `${s.token}.${s.passcodeHash}`).update("passcode ok").digest("base64url");
export const passCookie = (s: Share) => `share_${s.id.slice(0, 8)}`;

export async function isUnlocked(s: Share) {
  return !s.passcodeHash || (await cookies()).get(passCookie(s))?.value === passProof(s);
}
