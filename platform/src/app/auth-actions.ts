"use server";
import { and, eq, gt } from "drizzle-orm";
import { redirect } from "next/navigation";
import { z } from "zod";
import { allow, checkSecret, clientIp, endSession, hashSecret, hashToken, hasUsers, startSession } from "@/lib/auth";
import { getDb, schema } from "@/lib/db";

export type FormState = { error?: string; ok?: string } | null;

const password = z.string().min(10, "Use at least 10 characters for the password").max(200);
const person = z.object({ name: z.string().trim().min(1, "Enter your name").max(100), password });

export async function login(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 200);
  const pw = String(form.get("password") ?? "").slice(0, 200);
  if (!(await allow(`login:${email}`, 10, 15)) || !(await allow(`login-ip:${await clientIp()}`, 30, 15))) {
    return { error: "Too many attempts. Wait 15 minutes and try again." };
  }
  const [user] = await (await getDb()).select().from(schema.users).where(eq(schema.users.email, email));
  // Hash either way so a wrong email takes as long as a wrong password.
  const ok = user ? await checkSecret(pw, user.passwordHash) : (await hashSecret(pw), false);
  if (!ok) return { error: "That email and password don't match." };
  await startSession(user.id);
  redirect("/");
}

export async function setup(_: FormState, form: FormData): Promise<FormState> {
  if (await hasUsers()) redirect("/login");
  const code = process.env.SETUP_CODE;
  if (!code && process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_DB !== "1") return { error: "Set SETUP_CODE on the server first, then enter it here." };
  if (code) {
    if (!(await allow("setup", 10, 15))) return { error: "Too many attempts. Wait 15 minutes and try again." };
    if (hashToken(String(form.get("code") ?? "")) !== hashToken(code)) return { error: "That setup code isn't right." };
  }
  const parsed = person.extend({ email: z.email("Enter a valid email address") }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password } = parsed.data;
  const [user] = await (await getDb()).insert(schema.users).values({ name, email: email.toLowerCase(), passwordHash: await hashSecret(password) }).returning();
  await startSession(user.id);
  redirect("/");
}

export async function join(token: string, _: FormState, form: FormData): Promise<FormState> {
  const parsed = person.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const db = await getDb();
  const passwordHash = await hashSecret(parsed.data.password);
  // Deleting the invite as it's read means it can only be used once.
  const [invite] = await db.delete(schema.invites).where(and(eq(schema.invites.tokenHash, hashToken(token)), gt(schema.invites.expiresAt, new Date()))).returning();
  if (!invite) return { error: "This invitation has expired or was already used. Ask for a new one." };
  const [user] = await db.insert(schema.users).values({ email: invite.email, name: parsed.data.name, passwordHash }).onConflictDoNothing().returning();
  if (!user) return { error: "There's already an account for that email. Sign in instead." };
  await startSession(user.id);
  redirect("/");
}

export async function logout() {
  await endSession();
  redirect("/login");
}
