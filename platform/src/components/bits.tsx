"use client";
import { startTransition as startSubmit, useActionState, useState, useTransition } from "react";
import type { FormState } from "@/app/auth-actions";
import type { Stage } from "@/lib/db/schema";

/** A button that runs a server action, optionally asking for a second click first. */
export function ActionButton({ run, children, className = "btn btn-quiet", confirm }: { run: () => Promise<unknown>; children: React.ReactNode; className?: string; confirm?: string }) {
  const [busy, start] = useTransition();
  const [armed, setArmed] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (confirm && !armed) return setArmed(true);
        setArmed(false);
        start(async () => void (await run()));
      }}
    >
      {armed ? confirm : children}
    </button>
  );
}

export function SaveForm({ action, children, submit = "Save", className = "space-y-4" }: { action: (s: FormState, f: FormData) => Promise<FormState>; children: React.ReactNode; submit?: string; className?: string }) {
  const [state, run, busy] = useActionState(action, null);
  return (
    <form
      // Submitting by hand keeps what was typed when the server sends back an error.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startSubmit(() => run(data));
      }}
      className={className}
    >
      {children}
      {state?.error && <p role="alert" className="error">{state.error}</p>}
      <div className="flex items-center gap-3">
        <button className="btn" disabled={busy}>{busy ? "Saving…" : submit}</button>
        {state?.ok && !busy && (state.ok.startsWith("http") ? <CopyField value={state.ok} /> : <span role="status" className="text-sm text-soft">{state.ok}</span>)}
      </div>
    </form>
  );
}

export function CopyField({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="flex min-w-0 flex-1 gap-2">
      <input readOnly value={value} aria-label="Link" className="field min-w-0 flex-1 text-sm" onFocus={(e) => e.target.select()} />
      <button type="button" className="btn btn-quiet" onClick={() => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); })}>
        {done ? "Copied" : "Copy"}
      </button>
    </span>
  );
}

export function StagePicker({ stage, stages, change }: { stage: Stage; stages: [Stage, string][]; change: (s: Stage) => Promise<void> }) {
  const [busy, start] = useTransition();
  return (
    <select aria-label="Stage" className="field w-auto font-medium" value={stage} disabled={busy} onChange={(e) => { const next = e.target.value as Stage; start(() => change(next)); }}>
      {stages.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
    </select>
  );
}

export function FollowUp({ value, change }: { value: string | null; change: (d: string) => Promise<void> }) {
  const [busy, start] = useTransition();
  return <input type="date" aria-label="Follow up on" className="field w-auto" defaultValue={value ?? ""} key={value} disabled={busy} onChange={(e) => { const v = e.target.value; if (!v || /^20\d\d/.test(v)) start(() => change(v)); }} />;
}

export function NoteForm({ add }: { add: (f: FormData) => Promise<void> }) {
  const [busy, start] = useTransition();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        start(async () => { await add(data); form.reset(); });
      }}
    >
      <label className="sr-only" htmlFor="note">Note</label>
      <textarea id="note" name="body" required rows={3} className="field" placeholder="What did you learn? Who did you speak to?" />
      <button className="btn mt-2" disabled={busy}>Add note</button>
    </form>
  );
}
