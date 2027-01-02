"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GROUPS } from "@/lib/discovery/categories";
import { CLASSES, COUNTIES } from "@/lib/discovery/licenses";
import type { ListState } from "@/lib/discovery/contractors";
import { ago } from "@/lib/dates";
import { post } from "@/lib/client";

export function Finder({ defaultArea, list, start = "all" }: { defaultArea: string; list: ListState; start?: "all" | "licensed" }) {
  const router = useRouter();
  const [mode, setMode] = useState(start);
  const [area, setArea] = useState(defaultArea);
  const [radius, setRadius] = useState(3);
  const [groups, setGroups] = useState<string[]>(["home", "auto"]);
  const [classes, setClasses] = useState<string[]>(["C36", "C20"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const licensed = mode === "licensed";
  const ready = !licensed || list.kept > 0;

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (licensed ? !classes.length : !groups.length) return setError(licensed ? "Pick at least one trade." : "Pick at least one kind of business.");
    setBusy(true);
    setError("");
    const res = await post<{ searchId: string; kept: number; scanned: number }>("/api/search", { area, radiusMiles: radius, ...(licensed ? { classes } : { groups }) });
    if (res.ok && res.kept) return router.push(`/businesses?search=${res.searchId}`);
    setBusy(false);
    if (!res.ok) setError(res.error);
    else if (licensed) setError(res.scanned ? `None of the ${res.scanned.toLocaleString()} contractors there hold a current license in those trades. Try a wider distance, or add a file with more trades.` : `No contractors on the list there. It covers ${list.counties.join(" and ")} County.`);
    else setError(`Looked at ${res.scanned.toLocaleString()} listings and none matched. Try a wider distance or more kinds of business.`);
  }

  const options = licensed ? CLASSES.map(([id, label]) => ({ id, label: label.replace(/(?<!General) contractor$/, "") })) : GROUPS;
  const [picked, setPicked] = licensed ? [classes, setClasses] : [groups, setGroups];
  return (
    <div className="panel mt-6 max-w-2xl space-y-6 p-5 sm:p-6">
      <div role="group" aria-label="Where to look" className="grid grid-cols-2 gap-1 rounded-md bg-tint p-1">
        {([["all", "All businesses"], ["licensed", "Contractors"]] as const).map(([v, l]) => (
          <button key={v} type="button" aria-pressed={mode === v} disabled={busy} onClick={() => { setMode(v); setError(""); }} className={`min-h-10 rounded px-2 text-sm font-medium ${mode === v ? "bg-white text-leaf-dark shadow-sm" : "text-soft hover:text-ink"}`}>{l}</button>
        ))}
      </div>
      {licensed && <ContractorList list={list} />}
      {ready && (
        <form onSubmit={run} className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
            <div>
              <label className="label" htmlFor="area">Area</label>
              <input id="area" className="field" value={area} onChange={(e) => setArea(e.target.value)} placeholder="ZIP code, or city and state" required />
            </div>
            <div>
              <label className="label" htmlFor="radius">Within</label>
              <select id="radius" className="field" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
                {[1, 2, 3, 5, 10, 15, 25].map((m) => <option key={m} value={m}>{m} {m === 1 ? "mile" : "miles"}</option>)}
              </select>
            </div>
          </div>
          <fieldset>
            <legend className="label">{licensed ? "Trades" : "Kinds of business"}</legend>
            <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
              {options.map((g) => (
                <label key={g.id} className="flex min-h-9 items-center gap-2.5">
                  <input type="checkbox" className="size-4 accent-leaf" checked={picked.includes(g.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, g.id] : picked.filter((x) => x !== g.id))} />
                  {g.label}
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="btn" disabled={busy}>{busy ? (licensed ? "Matching licenses with listings…" : "Looking through the directory…") : licensed ? "Find contractors" : "Find businesses"}</button>
        </form>
      )}
    </div>
  );
}

const PORTAL = "https://www.cslb.ca.gov/OnlineServices/DataPortal/";

/** Loads and describes the state's license list. */
function ContractorList({ list }: { list: ListState }) {
  const router = useRouter();
  const [counties, setCounties] = useState(list.counties);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const picker = (label: string, accept: string) => (
    <label className={`btn ${list.kept ? "btn-quiet" : ""} w-fit cursor-pointer focus-within:outline-2 focus-within:outline-offset-2`}>{label}<input type="file" accept={accept} className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void load(f); }} /></label>
  );
  const loading = list.status === "loading" || sending;

  useEffect(() => {
    if (list.status !== "loading") return;
    const t = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(t);
  }, [list.status, router]);

  async function load(file?: File) {
    setSending(true);
    setError("");
    const url = `/api/contractors?counties=${encodeURIComponent(counties.join(","))}`;
    const res = file
      ? await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file }).then((r) => r.json()).catch(() => ({ ok: false, error: "The file didn't get through. Try again." }))
      : await post(url, {});
    setSending(false);
    if (!res.ok) setError(res.error);
    router.refresh();
  }

  if (loading) return <p role="status" className="note">Loading the list. {sending ? "Keep this page open." : "It takes a few minutes, and you can leave this page while it works."}</p>;
  const form = (
    <div className="space-y-4">
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>Open <a className="link" href={`${PORTAL}ListByCounty`} target="_blank" rel="noreferrer">the state&apos;s free download page</a>.</li>
        <li>Pick up to 10 trades and your county, then tap Download.</li>
        <li>Come back and choose the file it saved.</li>
      </ol>
      {picker("Choose the county file", ".xlsx,.xls")}
      <p className="text-sm text-soft">Each file adds to what you have, so repeat it for more trades or counties.</p>
      <details className="text-sm">
        <summary className="font-medium">Load all of California instead</summary>
        <div className="mt-2 space-y-3">
          <p className="text-soft">This covers every trade, but the file is about 80 MB and the state&apos;s website often cuts it short. It replaces what you have with the counties ticked here.</p>
          <fieldset>
            <legend className="label">Counties to keep</legend>
            <div className="grid grid-cols-2 gap-x-4">
              {COUNTIES.map((c) => (
                <label key={c} className="flex min-h-9 items-center gap-2.5"><input type="checkbox" className="size-4 accent-leaf" checked={counties.includes(c)} onChange={(e) => setCounties(e.target.checked ? [...counties, c] : counties.filter((x) => x !== c))} />{c}</label>
              ))}
            </div>
          </fieldset>
          <button type="button" className="btn btn-quiet" disabled={!counties.length} onClick={() => load()}>Try it automatically</button>
          <p className="text-soft">Or download License Master as CSV from <a className="link" href={`${PORTAL}ContractorList`} target="_blank" rel="noreferrer">this page</a> and choose it here.</p>
          {picker("Choose the CSV file", ".csv,text/csv")}
        </div>
      </details>
    </div>
  );
  return (
    <div className="space-y-3">
      {(error || list.error) && <p role="alert" className="error">{error || list.error}</p>}
      {list.kept ? (
        <>
          <p className="text-sm text-soft">{list.kept.toLocaleString()} contractors in {list.counties.join(" and ")} County, loaded {ago(new Date(list.loadedAt!)).toLowerCase()}. Results leave out licenses that are expired or suspended.</p>
          <details><summary className="text-sm font-medium">Add trades or update</summary><div className="mt-3">{form}</div></details>
        </>
      ) : (
        <>
          <p className="text-soft">California publishes every licensed contractor, with their trade, phone number and how long they&apos;ve been licensed. Load the trades you want once, then search them by area.</p>
          {form}
        </>
      )}
    </div>
  );
}
