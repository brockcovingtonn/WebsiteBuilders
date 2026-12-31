"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { GROUPS } from "@/lib/discovery/categories";
import { post } from "@/lib/client";

export function Finder({ defaultArea }: { defaultArea: string }) {
  const router = useRouter();
  const [area, setArea] = useState(defaultArea);
  const [radius, setRadius] = useState(3);
  const [groups, setGroups] = useState<string[]>(["home", "auto"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!groups.length) return setError("Pick at least one kind of business.");
    setBusy(true);
    setError("");
    const res = await post<{ searchId: string; kept: number; scanned: number }>("/api/search", { area, radiusMiles: radius, groups });
    if (!res.ok) {
      setBusy(false);
      return setError(res.error);
    }
    if (!res.kept) {
      setBusy(false);
      return setError(`Looked at ${res.scanned.toLocaleString()} listings and none matched. Try a wider distance or more kinds of business.`);
    }
    router.push(`/businesses?search=${res.searchId}`);
  }

  return (
    <form onSubmit={run} className="panel mt-6 max-w-2xl space-y-6 p-5 sm:p-6">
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
        <legend className="label">Kinds of business</legend>
        <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
          {GROUPS.map((g) => (
            <label key={g.id} className="flex min-h-9 items-center gap-2.5">
              <input type="checkbox" className="size-4 accent-leaf" checked={groups.includes(g.id)} onChange={(e) => setGroups(e.target.checked ? [...groups, g.id] : groups.filter((x) => x !== g.id))} />
              {g.label}
            </label>
          ))}
        </div>
      </fieldset>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Looking through the directory…" : "Find businesses"}</button>
    </form>
  );
}
