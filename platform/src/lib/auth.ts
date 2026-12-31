import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb, schema } from "./db";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = "session";
const DAYS = 30;

export const newToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function hashSecret(secret: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await scrypt(secret, salt, 64)).toString("base64")}`;
}

export async function checkSecret(secret: string, stored: string) {
  const [salt, hash] = stored.split(".").map((s) => Buffer.from(s, "base64"));
  return timingSafeEqual(await scrypt(secret, salt, 64), hash);
}

export async function startSession(userId: string) {
  const db = await getDb();
  const token = newToken();
  const expiresAt = new Date(Date.now() + DAYS * 86_400_000);
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  await db.insert(schema.sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1", path: "/", expires: expiresAt });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await (await getDb()).delete(schema.sessions).where(eq(schema.sessions.tokenHash, hashToken(token)));
  jar.delete(COOKIE);
}

export const currentUser = cache(async () => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const db = await getDb();
  const [row] = await db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.tokenHash, hashToken(token)), gt(schema.sessions.expiresAt, new Date())));
  return row ?? null;
});

/** For pages and server actions. */
export async function requireUser() {
  return (await currentUser()) ?? redirect("/login");
}

export async function hasUsers() {
  const rows = await (await getDb()).select({ id: schema.users.id }).from(schema.users).limit(1);
  return rows.length > 0;
}

/** Counts an attempt; false once `limit` is passed within the window. */
export async function allow(key: string, limit: number, minutes: number) {
  const db = await getDb();
  const resetAt = new Date(Date.now() + minutes * 60_000);
  const [row] = await db
    .insert(schema.rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: schema.rateLimits.key,
      set: {
        count: sql`case when ${schema.rateLimits.resetAt} < now() then 1 else ${schema.rateLimits.count} + 1 end`,
        resetAt: sql`case when ${schema.rateLimits.resetAt} < now() then excluded.reset_at else ${schema.rateLimits.resetAt} end`,
      },
    })
    .returning();
  return row.count <= limit;
}

export async function clientIp() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0].trim() || "local";
}
