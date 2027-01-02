import { desc } from "drizzle-orm";
import Link from "next/link";
import { Finder } from "@/components/finder";
import { SaveForm } from "@/components/bits";
import { ago } from "@/lib/dates";
import { getDb, schema } from "@/lib/db";
import { GROUPS } from "@/lib/discovery/categories";
import { listState } from "@/lib/discovery/contractors";
import { classLabel } from "@/lib/discovery/licenses";
import { addBusiness } from "../actions";

export const metadata = { title: "Find businesses" };

export default async function Find({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const licensed = (await searchParams).from === "licenses";
  const list = await listState();
  const recent = await (await getDb()).select().from(schema.searches).orderBy(desc(schema.searches.createdAt)).limit(10);
  return (
    <>
      <h1>Find businesses</h1>
      <p className="mt-1 max-w-prose text-soft">Searches an open business directory that is updated monthly, or the state's list of licensed contractors. Chains and closed businesses are left out.</p>
      <Finder defaultArea={recent[0]?.label ?? "Van Nuys, CA"} list={list} start={licensed ? "licensed" : "all"} />
      <div className="mt-10 grid max-w-4xl gap-10 md:grid-cols-2">
        {!!recent.length && (
          <section>
            <h2>Recent searches</h2>
            <ul className="panel mt-2 divide-y divide-line">
              {recent.map((s) => (
                <li key={s.id}>
                  <Link className="block px-4 py-3 hover:bg-tint" href={`/businesses?search=${s.id}`}>
                    <span className="flex justify-between gap-3"><span className="font-medium">{s.label}, {s.radiusMiles} mi</span><span className="text-sm text-soft">{ago(s.createdAt)}</span></span>
                    <span className="text-sm text-soft">{s.kept} found. {s.groups.map((g) => g.startsWith("license:") ? classLabel(g.slice(8)) : GROUPS.find((x) => x.id === g)?.label).filter(Boolean).join(", ")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2>Add one yourself</h2>
          <SaveForm action={addBusiness} submit="Add business" className="mt-2 space-y-3">
            <div><label className="label" htmlFor="n">Business name</label><input id="n" name="name" className="field" required /></div>
            <div><label className="label" htmlFor="w">Website, if they have one</label><input id="w" name="website" className="field" /></div>
            <div><label className="label" htmlFor="p">Phone</label><input id="p" name="phone" className="field" /></div>
          </SaveForm>
        </section>
      </div>
    </>
  );
}
