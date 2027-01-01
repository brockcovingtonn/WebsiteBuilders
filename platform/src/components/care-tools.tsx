"use client";
import { useRef, useState, useTransition } from "react";
import { ActionButton } from "@/components/bits";
import { Photos } from "@/components/client-page";
import type { RequestStatus } from "@/lib/db/schema";

export function StepBox({ text, forClient, done, tick, remove }: { text: string; forClient: boolean; done: boolean; tick: (done: boolean) => Promise<void>; remove: () => Promise<void> }) {
  const [busy, start] = useTransition();
  return (
    <li className="group flex items-start gap-3 py-2">
      <label className="flex min-w-0 flex-1 cursor-pointer gap-3">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-leaf" checked={done !== busy} disabled={busy} onChange={() => start(() => tick(!done))} />
        <span className={`min-w-0 break-words ${done ? "text-soft" : ""}`}>{text}{forClient && <span className="ml-2 rounded bg-tint px-1.5 py-0.5 text-xs font-medium whitespace-nowrap text-leaf-dark">Client does this</span>}</span>
      </label>
      <ActionButton className="-my-1 min-h-8 min-w-8 shrink-0 text-sm text-soft underline-offset-4 hover:text-rust hover:underline" confirm="Remove it?" run={remove}><span aria-hidden>×</span><span className="sr-only">Remove “{text}”</span></ActionButton>
    </li>
  );
}

/** Sends the form, then clears it. */
function useSend(add: (f: FormData) => Promise<void>) {
  const [busy, start] = useTransition();
  return { busy, onSubmit: (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); start(async () => { await add(data); form.reset(); }); } };
}

export function AddStep({ add }: { add: (f: FormData) => Promise<void> }) {
  const { busy, onSubmit } = useSend(add);
  return (
    <details className="border-t border-line py-2">
      <summary className="text-sm font-medium">Add a step</summary>
      <form onSubmit={onSubmit} className="mt-2 space-y-2">
        <input name="text" required maxLength={300} className="field" aria-label="Step" placeholder="Get the logo from their sign maker" />
        <div className="flex flex-wrap items-center justify-between gap-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" name="forClient" className="size-4 accent-leaf" />The client does this</label><button className="btn btn-quiet btn-sm" disabled={busy}>Add</button></div>
      </form>
    </details>
  );
}

export function NewRequest({ add }: { add: (f: FormData) => Promise<void> }) {
  const { busy, onSubmit } = useSend(add);
  return (
    <details className="mt-3">
      <summary className="text-sm font-medium">Add one they told you about</summary>
      <form onSubmit={onSubmit} className="mt-2"><textarea name="body" required rows={2} maxLength={4000} className="field" aria-label="What they want changed" placeholder="New summer hours, from the phone call" /><button className="btn btn-quiet btn-sm mt-2" disabled={busy}>Add request</button></form>
    </details>
  );
}

const LABEL: Record<RequestStatus, string> = { new: "New", doing: "Started", done: "Done", declined: "Said no" };

export function RequestCard({ r, answer }: { r: { body: string; photos: string[]; status: RequestStatus; reply: string | null; when: string }; answer: (status: RequestStatus, reply: string) => Promise<void> }) {
  const reply = useRef<HTMLTextAreaElement>(null);
  const [need, setNeed] = useState(false);
  const open = r.status === "new" || r.status === "doing";
  const set = (s: RequestStatus) => async () => {
    const text = reply.current?.value ?? r.reply ?? "";
    // A no without a reason reads badly on their page.
    if (s === "declined" && !text.trim()) { setNeed(true); reply.current?.focus(); return; }
    await answer(s, text);
  };
  return (
    <li className="panel p-4">
      <p className="flex justify-between gap-4 text-sm"><span className={r.status === "new" ? "font-semibold text-leaf" : "font-medium"}>{LABEL[r.status]}</span><span className="shrink-0 text-soft">{r.when}</span></p>
      <p className="mt-1 break-words whitespace-pre-wrap">{r.body}</p>
      <Photos ids={r.photos} />
      {open ? (
        <>
          <label className="mt-3 block"><span className="label">Your reply</span><textarea ref={reply} rows={2} maxLength={2000} className="field" defaultValue={r.reply ?? ""} placeholder="Optional. They see it on their page" /></label>
          {need && <p role="alert" className="error mt-2">Write a short reason first. They will see it.</p>}
          <div className="mt-3 flex flex-wrap gap-2"><ActionButton className="btn btn-sm" run={set("done")}>Mark as done</ActionButton><ActionButton className="btn btn-quiet btn-sm" run={set("doing")}>{r.status === "new" ? "Start on it" : "Save reply"}</ActionButton><ActionButton className="btn btn-danger" run={set("declined")}>Say no</ActionButton></div>
        </>
      ) : (
        <>
          {r.reply && <p className="mt-3 rounded-md bg-tint px-3 py-2 break-words whitespace-pre-wrap">{r.reply}</p>}
          <ActionButton className="btn btn-text mt-2" run={set("doing")}>Open it again</ActionButton>
        </>
      )}
    </li>
  );
}
