"use client";
import { useState, useTransition } from "react";
import { sendPhoto } from "@/lib/client";
import type { RequestStatus } from "@/lib/db/schema";
import { dollars } from "@/lib/proposal";

type Ask = { id: string; body: string; photos: string[]; status: RequestStatus; reply: string | null; sent: string };
type Reply = Promise<{ error?: string }>;
type Props = {
  token: string;
  business: string;
  company: string;
  live: { href: string; label: string } | null;
  sample: string | null;
  steps: { id: string; text: string; done: boolean }[];
  requests: Ask[];
  plan: { name: string | null; monthly: number | null; renews: string | null; domain: string | null; domainRenews: string | null };
  photos: boolean;
  send: (body: string, photos: string[]) => Reply;
  finish: (stepId: string) => Reply;
};

const MAX_PHOTOS = 4;
const SAID: Record<RequestStatus, string> = { new: "Sent", doing: "Working on it", done: "Done", declined: "Answered" };

/** What a client sees: their site, what we need from them, and a place to ask for changes. */
export function ClientPage({ token, business, company, live, sample, steps, requests, plan, photos, send, finish }: Props) {
  const todo = steps.filter((s) => !s.done);
  const facts: [string, string | null][] = [["Plan", plan.name], ["Monthly", plan.monthly ? dollars(plan.monthly) : null], ["Plan renews", plan.renews], ["Web address", plan.domain], ["Address renews", plan.domainRenews]];
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
      <p className="text-soft">{company}</p>
      <h1 className="text-3xl break-words">{business}</h1>
      {live ? <p className="mt-3">Your website is live. <a className="link font-medium" href={live.href} target="_blank" rel="noreferrer">{live.label}</a></p> : <p className="mt-3">We&apos;re getting your website ready. {sample && <a className="link font-medium" href={sample}>See how it looks so far</a>}</p>}

      {!!steps.length && !!(todo.length || !live) && (
        <section className="mt-9">
          <h2 className="text-lg">What we need from you</h2>
          {todo.length ? <ul className="panel mt-3 divide-y divide-line">{steps.map((s) => <Step key={s.id} {...s} finish={finish} />)}</ul> : <p className="mt-2 text-soft">Nothing right now. We have everything we asked for.</p>}
        </section>
      )}

      <section className="mt-9">
        <h2 className="text-lg">{live ? "Ask for a change" : "Send us something"}</h2>
        <AskForm token={token} photos={photos} live={!!live} send={send} />
      </section>

      {!!requests.length && (
        <section className="mt-9">
          <h2 className="text-lg">What you&apos;ve sent</h2>
          <ul className="mt-3 space-y-3">
            {requests.map((r) => (
              <li key={r.id} className="panel p-4">
                <p className="flex justify-between gap-4 text-sm"><span className={r.status === "done" ? "font-semibold text-leaf" : "font-medium"}>{SAID[r.status]}</span><span className="shrink-0 text-soft">{r.sent}</span></p>
                <p className="mt-1 break-words whitespace-pre-wrap">{r.body}</p>
                <Photos ids={r.photos} />
                {r.reply && <p className="mt-3 rounded-md bg-tint px-3 py-2 break-words whitespace-pre-wrap"><span className="block text-sm font-medium">{company}</span>{r.reply}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {facts.some(([, v]) => v) && (
        <section className="mt-9">
          <h2 className="text-lg">Your plan</h2>
          <dl className="mt-3 grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-1">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
        </section>
      )}
      <p className="mt-10 text-sm text-soft">This page is private. Only share the link with people who can speak for {business}.</p>
    </main>
  );
}

export function Photos({ ids }: { ids: string[] }) {
  // eslint-disable-next-line @next/next/no-img-element
  return ids.length ? <p className="mt-3 flex flex-wrap gap-2">{ids.map((id, n) => <a key={id} href={`/files/${id}`} target="_blank" rel="noreferrer"><img src={`/files/${id}`} alt={`Photo ${n + 1}`} className="size-20 rounded-md border border-line object-cover" /></a>)}</p> : null;
}

function Step({ id, text, done, finish }: { id: string; text: string; done: boolean; finish: Props["finish"] }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  return (
    <li className="px-4 py-3">
      <div className="flex items-center justify-between gap-4">
        <span className={`min-w-0 break-words ${done ? "text-soft" : ""}`}>{text}</span>
        {done ? <span className="shrink-0 text-sm font-semibold text-leaf">Done</span> : <button type="button" className="btn btn-quiet btn-sm shrink-0" disabled={busy} aria-label={`I've done this: ${text}`} onClick={() => start(async () => setError((await finish(id)).error ?? ""))}>I&apos;ve done this</button>}
      </div>
      {error && <p role="alert" className="error mt-2">{error}</p>}
    </li>
  );
}

function AskForm({ token, photos, live, send }: { token: string; photos: boolean; live: boolean; send: Props["send"] }) {
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const add = (list: FileList | null) => {
    const next = [...files, ...(list ?? [])];
    setError(next.length > MAX_PHOTOS ? `You can send ${MAX_PHOTOS} photos at a time.` : "");
    setFiles(next.slice(0, MAX_PHOTOS));
  };

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get("body") ?? "");
    setError("");
    setSent(false);
    try {
      const ids: string[] = [];
      for (const [n, f] of files.entries()) {
        setBusy(`Sending photo ${n + 1} of ${files.length}…`);
        const res = await sendPhoto(token, f);
        if (!res.ok) return setError(`${f.name}: ${res.error}`);
        ids.push(res.id);
      }
      setBusy("Sending…");
      const res = await send(body, ids);
      if (res.error) return setError(res.error);
      form.reset();
      setFiles([]);
      setSent(true);
    } catch {
      setError("It didn't send. Check your connection and try again.");
    } finally {
      setBusy("");
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3">
      <label className="block"><span className="label">{live ? "What would you like changed?" : "Anything you want on the site, in your own words"}</span><textarea name="body" required rows={4} maxLength={4000} className="field" placeholder={live ? "We're closed the first week of July" : "Our hours, services, prices, or a story about how you started"} /></label>
      {photos && (
        <div>
          <label className="btn btn-quiet relative">Add photos<input type="file" accept="image/*" multiple className="absolute inset-0 cursor-pointer opacity-0" disabled={!!busy} onChange={(e) => { add(e.target.files); e.target.value = ""; }} /></label>
          {!!files.length && <ul className="mt-2 space-y-1 text-sm">{files.map((f, n) => <li key={n} className="flex items-center gap-3"><span className="min-w-0 truncate">{f.name}</span><button type="button" className="btn btn-danger" disabled={!!busy} onClick={() => setFiles(files.filter((_, x) => x !== n))}>Remove</button></li>)}</ul>}
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn" disabled={!!busy}>{busy || "Send"}</button>
        {sent && <span role="status">Thank you. We&apos;ll reply on this page.</span>}
      </div>
    </form>
  );
}
