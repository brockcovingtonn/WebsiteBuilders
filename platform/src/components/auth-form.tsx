"use client";
import { useActionState } from "react";
import type { FormState } from "@/app/auth-actions";

export type AuthField = { name: string; label: string; type?: string; autoComplete?: string; hint?: string };

export function AuthForm({ action, fields, submit }: { action: (s: FormState, f: FormData) => Promise<FormState>; fields: AuthField[]; submit: string }) {
  const [state, run, busy] = useActionState(action, null);
  return (
    <form action={run} className="space-y-4">
      {fields.map((f) => (
        <div key={f.name}>
          <label className="label" htmlFor={f.name}>{f.label}</label>
          <input className="field" id={f.name} name={f.name} type={f.type ?? "text"} autoComplete={f.autoComplete} required />
          {f.hint && <p className="mt-1 text-sm text-soft">{f.hint}</p>}
        </div>
      ))}
      {state?.error && <p role="alert" className="error">{state.error}</p>}
      <button className="btn w-full" disabled={busy}>{busy ? "One moment…" : submit}</button>
    </form>
  );
}

export function AuthPage({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-12">
      <h1>{title}</h1>
      {intro && <p className="mt-1 text-soft">{intro}</p>}
      <div className="mt-6">{children}</div>
    </main>
  );
}
