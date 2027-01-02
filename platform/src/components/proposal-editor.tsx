"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { deleteProposal, savePackages, saveProposal, sendProposal } from "@/app/(app)/proposal-actions";
import { ActionButton } from "@/components/bits";
import { ProposalView } from "@/components/proposal-view";
import type { Package, ProposalEdit, ProposalItem } from "@/lib/proposal";

const parse = (v: string) => { const d = v.replace(/[^\d]/g, ""); return d ? Math.min(10_000_000, Number(d)) : null; };

function Price({ label, value, set }: { label: string; value: number | null; set: (n: number | null) => void }) {
  return <label className="block"><span className="label">{label}</span><input inputMode="numeric" className="field tabular-nums" value={value ?? ""} onChange={(e) => set(parse(e.target.value))} placeholder="0" /></label>;
}

export function ProposalEditor({ id, revision: start, initial, business, company }: { id: string; revision: number; initial: ProposalEdit; business: string; company: string }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState("");
  const [busy, run] = useTransition();
  const revision = useRef(start);
  const set = (next: Partial<ProposalEdit>) => { setP({ ...p, ...next }); setDirty(true); };
  const setItem = (n: number, next: Partial<ProposalItem>) => set({ items: p.items.map((x, i) => (i === n ? { ...x, ...next } : x)) });

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => dirty && e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    const res = await saveProposal(id, revision.current, p).catch(() => ({ ok: false as const, error: "Couldn't save. Check your connection and try again." }));
    if (!res.ok) { setError(res.error); return false; }
    revision.current = res.revision;
    setDirty(false);
    setError("");
    return true;
  };
  const send = async () => {
    if (!(await save())) return;
    const res = await sendProposal(id, revision.current).catch(() => ({ ok: false as const, error: "Couldn't finish. Try again." }));
    if (!res.ok) return setError(res.error);
    router.refresh();
  };

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-5">
        <label className="block"><span className="label">Title</span><input className="field" value={p.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} /></label>
        <label className="block"><span className="label">Opening</span><textarea rows={4} className="field" value={p.intro} maxLength={5000} onChange={(e) => set({ intro: e.target.value })} /></label>
        <div className="space-y-4">
          {p.items.map((it, n) => (
            <fieldset key={n} className="panel space-y-3 p-4">
              <legend className="sr-only">Item {n + 1}</legend>
              <label className="block"><span className="label">Item</span><input className="field" value={it.name} maxLength={200} onChange={(e) => setItem(n, { name: e.target.value })} /></label>
              <label className="block"><span className="label">What&apos;s included</span><textarea rows={3} className="field" value={it.detail} maxLength={1500} onChange={(e) => setItem(n, { detail: e.target.value })} /></label>
              <div className="grid grid-cols-2 gap-3">
                <Price label="Price ($)" value={it.amount} set={(amount) => setItem(n, { amount })} />
                <label className="block"><span className="label">Charged</span><select className="field" value={it.every} onChange={(e) => setItem(n, { every: e.target.value as ProposalItem["every"] })}><option value="once">One time</option><option value="month">Every month</option></select></label>
              </div>
              <button type="button" className="btn btn-danger" onClick={() => set({ items: p.items.filter((_, i) => i !== n) })}>Remove item</button>
            </fieldset>
          ))}
          <button type="button" className="btn btn-quiet w-full" disabled={p.items.length >= 30} onClick={() => set({ items: [...p.items, { name: "", detail: "", amount: null, every: "once" }] })}>Add an item</button>
        </div>
        <label className="block"><span className="label">Good to know</span><textarea rows={4} className="field" value={p.terms} maxLength={8000} onChange={(e) => set({ terms: e.target.value })} placeholder="What isn't included, how long it takes, how to cancel" /></label>
        <label className="block"><span className="label">Last day to accept</span><input type="date" className="field w-auto" value={p.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={busy} onClick={() => run(send)}>{busy ? "One moment…" : "Finish and get the link"}</button>
          <button className="btn btn-quiet" disabled={busy || !dirty} onClick={() => run(async () => void (await save()))}>{dirty ? "Save draft" : "Saved"}</button>
          <ActionButton className="btn btn-danger" confirm="Click again to delete" run={async () => { setDirty(false); await deleteProposal(id); }}>Delete</ActionButton>
        </div>
      </div>
      <section aria-label="What the client sees">
        <p className="label">What {business} will see</p>
        <div className="panel p-5 sm:p-8 [&_h1]:text-2xl"><ProposalView p={p} business={business} company={company} /></div>
      </section>
    </div>
  );
}

export function PackageEditor({ initial }: { initial: Package[] }) {
  const [list, setList] = useState(initial);
  const [message, setMessage] = useState<{ error?: string; ok?: string }>({});
  const [busy, run] = useTransition();
  const edit = (next: Package[]) => { setList(next); setMessage({}); };
  const set = (n: number, next: Partial<Package>) => edit(list.map((x, i) => (i === n ? { ...x, ...next } : x)));
  return (
    <div className="mt-3 space-y-4">
      {list.map((k, n) => (
        <fieldset key={n} className="panel space-y-3 p-4">
          <legend className="sr-only">Package {n + 1}</legend>
          <label className="block"><span className="label">Name</span><input className="field" value={k.name} maxLength={100} onChange={(e) => set(n, { name: e.target.value })} /></label>
          <label className="block"><span className="label">What&apos;s included</span><textarea rows={3} className="field" value={k.includes} maxLength={1500} onChange={(e) => set(n, { includes: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3"><Price label="One time ($)" value={k.setup} set={(setup) => set(n, { setup })} /><Price label="Every month ($)" value={k.monthly} set={(monthly) => set(n, { monthly })} /></div>
          <button type="button" className="btn btn-danger" onClick={() => edit(list.filter((_, i) => i !== n))}>Remove package</button>
        </fieldset>
      ))}
      {message.error && <p role="alert" className="error">{message.error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-quiet" disabled={list.length >= 12} onClick={() => edit([...list, { name: "", includes: "", setup: null, monthly: null }])}>Add a package</button>
        <button type="button" className="btn" disabled={busy} onClick={() => run(async () => setMessage(await savePackages(list).catch(() => ({ error: "Couldn't save. Try again." }))))}>{busy ? "Saving…" : "Save packages"}</button>
        {message.ok && <span role="status" className="text-sm text-soft">{message.ok}</span>}
      </div>
    </div>
  );
}
