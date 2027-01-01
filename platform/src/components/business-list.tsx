"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { setStage } from "@/app/(app)/actions";
import type { Stage } from "@/lib/db/schema";
import { post } from "@/lib/client";
import { mapLimit } from "@/lib/util";

export type BusinessRow = { id: string; name: string; category: string | null; place: string; stage: Stage; stageLabel: string; score: number | null; note: string | null; website: string | null; websiteKnown: boolean; host: string; hasPhone: boolean; hasEmail: boolean; doNotContact: boolean; sample: boolean };

export function CheckWebsites({ ids, remaining }: { ids: string[]; remaining: number }) {
  const router = useRouter();
  const [done, setDone] = useState<number | null>(null);
  const [failed, setFailed] = useState(0);
  const stop = useRef(false);
  const running = done !== null && done < ids.length && !stop.current;

  async function run() {
    stop.current = false;
    setDone(0);
    setFailed(0);
    await mapLimit(ids, 5, async (id) => {
      if (stop.current) return;
      const res = await post(`/api/businesses/${id}/audit`, {});
      if (!res.ok) {
        setFailed((n) => n + 1);
        if (res.status === 401) stop.current = true;
      }
      setDone((n) => (n ?? 0) + 1);
    });
    setDone(null);
    router.refresh();
  }

  if (!ids.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-tint px-4 py-3">
      {running ? (
        <>
          <progress className="h-2 w-40 accent-leaf" max={ids.length} value={done ?? 0} aria-label="Websites checked" />
          <span className="text-sm tabular-nums">{done} of {ids.length} checked</span>
          <button className="btn btn-text" onClick={() => { stop.current = true; setDone(null); router.refresh(); }}>Stop</button>
        </>
      ) : (
        <>
          <p className="mr-auto text-sm">{remaining.toLocaleString()} in this list {remaining === 1 ? "hasn't" : "haven't"} been checked yet. Checking visits each website and ranks the business.</p>
          {failed > 0 && <span className="text-sm text-rust">{failed} couldn&apos;t be checked</span>}
          <button className="btn btn-sm" onClick={run}>Check {ids.length === remaining ? "all" : "next"} {ids.length}</button>
        </>
      )}
    </div>
  );
}

export function BusinessList({ rows }: { rows: BusinessRow[] }) {
  const [busy, start] = useTransition();
  const [gone, setGone] = useState<string[]>([]);
  const move = (id: string, stage: Stage) => {
    setGone((g) => [...g, id]);
    start(async () => {
      await setStage(id, stage);
      setGone((g) => g.filter((x) => x !== id));
    });
  };
  return (
    <ul className="panel divide-y divide-line" aria-busy={busy}>
      {rows.map((b) => (
        <li key={b.id} className={`grid grid-cols-[3rem_1fr] items-center gap-x-3 px-4 py-3 lg:grid-cols-[3rem_minmax(0,1.3fr)_minmax(0,1.4fr)_auto] ${gone.includes(b.id) ? "opacity-40" : ""}`}>
          <span className={`text-xl font-semibold tabular-nums ${b.score === null ? "text-[#7d8a82]" : b.score >= 70 ? "text-leaf" : ""}`} title="Opportunity score out of 100">
            {b.score ?? "?"}
            <span className="sr-only">{b.score === null ? " not scored" : " out of 100"}</span>
          </span>
          <div className="min-w-0">
            <Link href={`/businesses/${b.id}`} className="block truncate font-medium hover:underline">{b.name}</Link>
            <p className="truncate text-sm text-soft">{[b.sample && "Sample", b.category, b.place].filter(Boolean).join(", ")}</p>
          </div>
          <div className="col-start-2 min-w-0 text-sm lg:col-start-3">
            <p className="truncate">{b.doNotContact ? "Do not contact" : (b.note ?? "Not checked yet")}</p>
            <p className="truncate text-soft">
              {b.website ? <a className="hover:underline" href={b.website} target="_blank" rel="noreferrer">{b.host}</a> : b.websiteKnown ? "No website" : "Look for a website"}
              {" · "}{b.hasPhone && b.hasEmail ? "Phone and email" : b.hasPhone ? "Phone only" : b.hasEmail ? "Email only" : "No phone or email"}
            </p>
          </div>
          <div className="col-start-2 mt-2 flex items-center gap-1 lg:col-start-4 lg:mt-0">
            {b.stage === "found" ? (
              <>
                <button className="btn btn-quiet btn-sm" onClick={() => move(b.id, "good_fit")}>Good fit</button>
                <button className="btn btn-text px-2" onClick={() => move(b.id, "not_a_fit")}>Not a fit</button>
              </>
            ) : (
              <span className="rounded-full bg-tint px-3 py-1 text-sm">{b.stageLabel}</span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
