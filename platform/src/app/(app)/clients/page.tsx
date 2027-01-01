import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { ActionButton } from "@/components/bits";
import { RENEWAL_LABEL, renewalsDue } from "@/lib/care";
import { careFor, openRequests } from "@/lib/clients";
import { today } from "@/lib/data";
import { ago, dayOf } from "@/lib/dates";
import { getDb, schema } from "@/lib/db";
import { dollars } from "@/lib/proposal";
import { renewed } from "../client-actions";

export const metadata = { title: "Clients" };

export default async function Clients() {
  const { businesses } = schema;
  const list = await (await getDb()).select().from(businesses).where(eq(businesses.stage, "client")).orderBy(asc(businesses.name));
  const [care, asks] = await Promise.all([careFor(list.map((b) => b.id)), openRequests()]);
  const now = today();
  const monthly = list.reduce((n, b) => n + (b.monthlyFee ?? 0), 0);
  const unpriced = list.filter((b) => b.monthlyFee === null).length;
  const due = list.flatMap((b) => renewalsDue(b, now, 60).map((r) => ({ ...r, b }))).sort((x, y) => x.on.localeCompare(y.on));

  return (
    <>
      <h1>Clients</h1>
      {!list.length ? <p className="mt-3 max-w-prose text-soft">When someone accepts a proposal they show up here, with a launch checklist, their change requests and their renewal dates. You can also set any business to Client yourself.</p> : (
        <>
          <p className="mt-1 text-soft">{list.length} {list.length === 1 ? "client" : "clients"}{monthly ? `, ${dollars(monthly)} a month` : ""}.{unpriced ? ` ${unpriced} ${unpriced === 1 ? "has" : "have"} no monthly fee set.` : ""}</p>
          <ul className="mt-6 grid gap-4 md:grid-cols-2">
            {list.map((b) => {
              const c = care.get(b.id)!;
              return (
                <li key={b.id} className="panel min-w-0 p-4">
                  <p className="flex items-baseline justify-between gap-4"><Link href={`/businesses/${b.id}`} className="min-w-0 font-medium break-words hover:underline">{b.name}</Link><span className={`shrink-0 text-sm ${c.live ? "font-semibold text-leaf" : "text-soft"}`}>{c.live ? "Live" : "Launching"}</span></p>
                  <p className="text-sm text-soft">{[b.plan, b.monthlyFee === null ? "No monthly fee set" : `${dollars(b.monthlyFee)} a month`, b.domain].filter(Boolean).join(". ")}</p>
                  {c.done < c.steps && (
                    <div className="mt-3 text-sm">
                      <div role="progressbar" aria-label="Launch checklist" aria-valuenow={c.done} aria-valuemax={c.steps} className="h-1.5 overflow-hidden rounded-full bg-tint"><div className="h-full bg-leaf" style={{ width: `${(c.done / c.steps) * 100}%` }} /></div>
                      <p className="mt-2"><span className="text-soft tabular-nums">{c.done} of {c.steps} done. Next:</span> {c.step}</p>
                    </div>
                  )}
                  {!!c.requests && <p className="mt-3 text-sm font-medium">{c.requests} change {c.requests === 1 ? "request" : "requests"} open</p>}
                </li>
              );
            })}
          </ul>
          <div className="mt-9 grid grid-cols-1 gap-8 lg:grid-cols-2">
            <section>
              <h2>Change requests</h2>
              {asks.length ? (
                <ul className="panel mt-2 divide-y divide-line">
                  {asks.map(({ r, name }) => <li key={r.id}><Link href={`/businesses/${r.businessId}`} className="block px-4 py-3 hover:bg-tint"><span className="flex justify-between gap-4"><span className="truncate font-medium">{name}</span><span className="shrink-0 text-sm text-soft">{r.status === "doing" ? "Started" : ago(r.createdAt)}</span></span><span className="line-clamp-2 text-sm text-soft">{r.body}</span></Link></li>)}
                </ul>
              ) : <p className="mt-2 text-soft">Nobody is waiting on a change.</p>}
            </section>
            <section>
              <h2>Renewals in the next 60 days</h2>
              {due.length ? (
                <ul className="panel mt-2 divide-y divide-line">
                  {due.map(({ b, kind, on }) => (
                    <li key={b.id + kind} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                      <span className="min-w-0"><Link href={`/businesses/${b.id}`} className="font-medium hover:underline">{b.name}</Link><span className={`block text-sm ${on < now ? "text-rust" : "text-soft"}`}>{RENEWAL_LABEL[kind]} {dayOf(on)}{on < now ? ", overdue" : ""}</span></span>
                      <ActionButton className="btn btn-quiet btn-sm" run={renewed.bind(null, b.id, kind)}>Renewed for a year</ActionButton>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-soft">None.</p>}
            </section>
          </div>
        </>
      )}
    </>
  );
}
