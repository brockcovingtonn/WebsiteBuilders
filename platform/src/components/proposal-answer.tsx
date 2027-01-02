"use client";
import { useActionState, useState } from "react";
import type { FormState } from "@/app/auth-actions";

type Act = (s: FormState, f: FormData) => Promise<FormState>;

export function ProposalAnswer({ business, company, accept, decline }: { business: string; company: string; accept: Act; decline: Act }) {
  const [no, setNo] = useState(false);
  const [yesState, sayYes, yesBusy] = useActionState(accept, null);
  const [noState, sayNo, noBusy] = useActionState(decline, null);
  return (
    <section className="panel mt-8 p-5 sm:p-6">
      {no ? (
        <form action={sayNo} className="space-y-4">
          <h2 className="text-lg">Not right for you?</h2>
          <label className="block"><span className="label">What would you change? (optional)</span><textarea name="reason" rows={4} maxLength={4000} className="field" /></label>
          {noState?.error && <p role="alert" className="error">{noState.error}</p>}
          <div className="flex flex-wrap gap-3"><button className="btn" disabled={noBusy}>{noBusy ? "Sending…" : "Say no for now"}</button><button type="button" className="btn btn-text" onClick={() => setNo(false)}>Go back</button></div>
        </form>
      ) : (
        <form action={sayYes} className="space-y-4">
          <h2 className="text-lg">Ready to go ahead?</h2>
          <label className="block"><span className="label">Your full name</span><input name="name" className="field" autoComplete="name" required maxLength={120} /></label>
          <label className="flex items-start gap-3"><input type="checkbox" name="agree" required className="mt-1 size-4 shrink-0 accent-leaf" /><span>I can accept this for {business}.</span></label>
          {yesState?.error && <p role="alert" className="error">{yesState.error}</p>}
          <button className="btn min-h-12 w-full text-base" disabled={yesBusy}>{yesBusy ? "One moment…" : "Accept this proposal"}</button>
          <p className="text-sm text-soft">You won&apos;t be charged now. {company} will send you an agreement and the first invoice.</p>
          <button type="button" className="btn btn-text" onClick={() => setNo(true)}>It&apos;s not right for me</button>
        </form>
      )}
    </section>
  );
}
