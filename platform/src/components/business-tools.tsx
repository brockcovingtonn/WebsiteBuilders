"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createShare, logOutreach, prepareEmail } from "@/app/(app)/actions";
import { CopyField } from "@/components/bits";
import { post } from "@/lib/client";

export function CheckOne({ id, checked }: { id: string; checked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button
        className="btn btn-quiet btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const res = await post(`/api/businesses/${id}/audit`, {});
          setError(res.ok ? "" : res.error);
          setBusy(false);
          router.refresh();
        }}
      >
        {busy ? "Checking…" : checked ? "Check again" : "Check website"}
      </button>
      {error && <p role="alert" className="error mt-2">{error}</p>}
    </>
  );
}

export function useSeconds(running: boolean) {
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!running) return;
    const began = Date.now();
    const t = setInterval(() => setS(Math.round((Date.now() - began) / 1000)), 1000);
    return () => { clearInterval(t); setS(0); };
  }, [running]);
  return s;
}

export function CreateStarter({ id, hasWebsite, aiReady, first, trade: usual, trades }: { id: string; trade: string; trades: string[][]; hasWebsite: boolean; aiReady: boolean; first: boolean }) {
  const router = useRouter();
  const [extra, setExtra] = useState("");
  const [trade, setTrade] = useState(usual);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const seconds = useSeconds(busy);

  async function run() {
    setBusy(true);
    setError("");
    const res = await post<{ siteId: string; note: string | null }>(`/api/businesses/${id}/starter`, { extra, useAi: aiReady, trade });
    if (res.ok) return router.push(`/builder/${res.siteId}${res.note ? `?note=${encodeURIComponent(res.note)}` : ""}`);
    setBusy(false);
    setError(res.error);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-soft">{hasWebsite ? "Reads their current website, copies the useful text, photos, logo and colors, and lays out a new version." : "There's no website on file, so this starts from their listing and anything you paste below."}</p>
      <label className="block"><span className="label">Design for</span>
        <select className="field" value={trade} onChange={(e) => setTrade(e.target.value)}>{trades.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </label>
      <details open={first && !hasWebsite}>
        <summary className="text-sm font-medium">Add what you know about them</summary>
        <label className="sr-only" htmlFor="extra">What you know about them</label>
        <textarea id="extra" rows={5} className="field mt-2" value={extra} maxLength={20000} onChange={(e) => setExtra(e.target.value)} placeholder="Paste text from their Facebook page, menu or price list, or your own notes" />
      </details>
      {!aiReady && <p className="note">AI is off, so this uses their own words where it can and typical wording for the trade where it can't. The builder lists what to confirm.</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn" disabled={busy} onClick={run}>{busy ? `Building the sample… ${seconds}s` : first ? "Create sample site" : "Create another version"}</button>
    </div>
  );
}

const CHANNELS = [["email", "Email"], ["phone", "Phone call"], ["visit", "Visit"], ["social", "Social message"]] as const;

export function Outreach({ id, email, blocked, links }: { id: string; email: string | null; blocked: boolean; links: { url: string; label: string }[] }) {
  const router = useRouter();
  const [channel, setChannel] = useState<(typeof CHANNELS)[number][0]>(email ? "email" : "phone");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [days, setDays] = useState(4);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [ready, setReady] = useState<{ to: string; subject: string; body: string } | null>(null);

  if (blocked) return <p className="note">This business is marked do not contact, so outreach is off.</p>;

  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setError("");
    await fn().catch(() => setError("Something went wrong. Try again."));
    setBusy("");
  };
  const finish = (b: string, s?: string) =>
    act("log", async () => {
      await logOutreach(id, { channel, subject: s, body: b, followUpDays: days || null });
      setSubject("");
      setBody("");
      setReady(null);
      router.refresh();
    });
  const mailto = ready && `mailto:${encodeURIComponent(ready.to)}?subject=${encodeURIComponent(ready.subject)}&body=${encodeURIComponent(ready.body.replace(/\n/g, "\r\n"))}`;
  const follow = (
    <label className="flex items-center gap-2 text-sm">
      Remind me in
      <select className="field w-auto py-1" value={days} onChange={(e) => setDays(Number(e.target.value))}>
        {[[2, "2 days"], [4, "4 days"], [7, "a week"], [14, "2 weeks"], [30, "a month"], [0, "never"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );

  return (
    <div className="space-y-3">
      <div role="group" aria-label="How" className="flex flex-wrap gap-1">
        {CHANNELS.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={channel === v} onClick={() => { setChannel(v); setReady(null); setError(""); }} className={`min-h-9 rounded-md px-3 text-sm font-medium ${channel === v ? "bg-tint text-leaf-dark" : "text-soft hover:text-ink"}`}>{l}</button>
        ))}
      </div>
      {channel !== "email" ? (
        <>
          <label className="sr-only" htmlFor="log">What happened</label>
          <textarea id="log" rows={3} className="field" value={body} onChange={(e) => setBody(e.target.value)} placeholder="What happened?" />
          <div className="flex flex-wrap items-center gap-4"><button className="btn" disabled={!!busy || !body.trim()} onClick={() => finish(body)}>Log it</button>{follow}</div>
        </>
      ) : ready ? (
        <>
          <div className="rounded-md bg-tint p-4 text-sm">
            <p className="text-soft">To {ready.to}</p>
            <p className="font-medium">{ready.subject}</p>
            <p className="mt-2 break-words whitespace-pre-wrap">{ready.body}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a className="btn" href={mailto!}>Open in my email app</a>
            <button className="btn btn-quiet" onClick={() => navigator.clipboard.writeText(ready.body)}>Copy message</button>
            <button className="btn btn-text" onClick={() => setReady(null)}>Edit</button>
          </div>
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-3"><button className="btn btn-quiet" disabled={!!busy} onClick={() => finish(ready.body, ready.subject)}>I sent it</button>{follow}</div>
        </>
      ) : (
        <>
          <div>
            <label className="label" htmlFor="subject">Subject</label>
            <input id="subject" className="field" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="body">Message</label>
            <textarea id="body" rows={11} className="field" value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          {body.includes("[LINK]") && (links.length ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              Put in the sample link:
              {links.map((l) => <button key={l.url} className="btn btn-quiet btn-sm" onClick={() => setBody(body.replaceAll("[LINK]", l.url))}>{l.label}</button>)}
            </div>
          ) : <p className="note">Create a private link to the sample first, then it can replace [LINK] here.</p>)}
          {error && <p role="alert" className="error">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn" disabled={!!busy || !body.trim()} onClick={() => act("prepare", async () => { const r = await prepareEmail(id, subject, body); if ("error" in r) setError(r.error); else setReady(r); })}>Review and send</button>
            <button
              className="btn btn-quiet"
              disabled={!!busy}
              onClick={() => act("draft", async () => {
                const r = await post<{ subject: string; body: string }>(`/api/businesses/${id}/draft`, {});
                if (!r.ok) return setError(r.error);
                setSubject(r.subject);
                setBody(r.body);
              })}
            >
              {busy === "draft" ? "Writing…" : body ? "Write a new draft" : "Write a draft for me"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function ShareForm({ siteId, onDone }: { siteId: string; onDone?: () => void }) {
  const [days, setDays] = useState(14);
  const [passcode, setPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  if (url) return <div className="space-y-2"><p className="text-sm">Anyone with this link{passcode ? " and the passcode" : ""} can see the sample.</p><CopyField value={url} /></div>;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <label><span className="label">Works for</span>
          <select className="field w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select>
        </label>
        <label className="min-w-40 flex-1"><span className="label">Passcode (optional)</span><input className="field" value={passcode} maxLength={60} autoComplete="off" onChange={(e) => setPasscode(e.target.value)} /></label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn" disabled={busy} onClick={async () => { setBusy(true); const r = await createShare(siteId, { days, passcode }).catch(() => ({ error: "Something went wrong. Try again." })); setBusy(false); if ("error" in r) setError(r.error); else { setUrl(r.url); onDone?.(); } }}>Create private link</button>
    </div>
  );
}
