"use client";
import { useActionState, useState } from "react";
import type { FormState } from "@/app/auth-actions";

export function ShareView({ token, business, company, proposal, feedback }: { token: string; proposal: string | null; business: string; company: string; feedback: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [open, setOpen] = useState(false);
  const [state, run, busy] = useActionState(feedback, null);
  return (
    <div className="flex h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 bg-ink px-4 py-2 text-white">
        <p className="min-w-0 truncate text-sm">A sample website for {business}, made by {company}</p>
        <div className="flex shrink-0 gap-2">
          {proposal && <a className="btn btn-sm" href={proposal}>See the price</a>}
          <button className="btn btn-quiet btn-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : "Give feedback"}</button>
        </div>
      </header>
      {open && (
        <form action={run} className="border-b border-line bg-white p-4">
          <div className="mx-auto max-w-xl">
            {state?.ok ? <p role="status">{state.ok}</p> : (
              <>
                <label className="label" htmlFor="feedback">What do you like? What would you change?</label>
                <textarea id="feedback" name="feedback" rows={3} required maxLength={4000} className="field" />
                {state?.error && <p role="alert" className="error mt-2">{state.error}</p>}
                <button className="btn mt-2" disabled={busy}>{busy ? "Sending…" : "Send"}</button>
              </>
            )}
          </div>
        </form>
      )}
      <iframe title={`Sample website for ${business}`} src={`/s/${token}/site`} sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-top-navigation-to-custom-protocols" className="min-h-0 w-full flex-1 bg-white" />
    </div>
  );
}
