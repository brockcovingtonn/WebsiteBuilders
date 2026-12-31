import { and, asc, count, desc, eq, inArray, lte, notInArray } from "drizzle-orm";
import Link from "next/link";
import { getDb, schema } from "@/lib/db";
import { STAGE_LABEL, today } from "@/lib/data";
import { ago } from "@/lib/dates";

const { businesses, inquiries, activities, shares, sites } = schema;

export default async function Today() {
  const db = await getDb();
  const [due, fresh, stages, feedback, viewed, best] = await Promise.all([
    db.select().from(businesses).where(and(lte(businesses.followUpOn, today()), notInArray(businesses.stage, ["lost", "not_a_fit"]))).orderBy(asc(businesses.followUpOn)).limit(20),
    db.select().from(inquiries).where(eq(inquiries.status, "new")).orderBy(desc(inquiries.createdAt)).limit(5),
    db.select({ stage: businesses.stage, n: count() }).from(businesses).groupBy(businesses.stage),
    db.select({ id: activities.id, body: activities.body, at: activities.createdAt, businessId: businesses.id, name: businesses.name }).from(activities).innerJoin(businesses, eq(businesses.id, activities.businessId)).where(eq(activities.kind, "feedback")).orderBy(desc(activities.createdAt)).limit(5),
    db.select({ id: shares.id, views: shares.views, at: shares.lastViewedAt, businessId: businesses.id, name: businesses.name }).from(shares).innerJoin(sites, eq(sites.id, shares.siteId)).innerJoin(businesses, eq(businesses.id, sites.businessId)).where(lte(shares.lastViewedAt, new Date())).orderBy(desc(shares.lastViewedAt)).limit(5),
    db.select().from(businesses).where(and(inArray(businesses.stage, ["found"]), eq(businesses.doNotContact, false))).orderBy(desc(businesses.score)).limit(20),
  ]);
  const n = Object.fromEntries(stages.map((s) => [s.stage, s.n]));
  const top = best.filter((b) => b.score !== null).slice(0, 5);
  const empty = !stages.length && !fresh.length;

  return (
    <>
      <h1>Today</h1>
      {empty ? (
        <section className="panel mt-6 max-w-xl p-6">
          <h2>Start by finding some businesses</h2>
          <p className="mt-1 text-soft">Pick an area and the kinds of business you want. You&apos;ll get a list ranked by how much a new website would help them.</p>
          <Link href="/find" className="btn mt-4">Find businesses</Link>
        </section>
      ) : (
        <>
          <ol className="panel mt-6 grid grid-cols-3 divide-line overflow-hidden sm:grid-cols-6 sm:divide-x">
            {(["found", "good_fit", "contacted", "talking", "proposal", "client"] as const).map((s) => (
              <li key={s}>
                <Link href={`/businesses?stage=${s}`} className="block px-4 py-3 hover:bg-tint">
                  <span className="block text-2xl font-semibold tabular-nums">{n[s] ?? 0}</span>
                  <span className="text-sm text-soft">{STAGE_LABEL[s]}</span>
                </Link>
              </li>
            ))}
          </ol>
          <div className="mt-8 grid gap-8 lg:grid-cols-2">
            <List title="Follow up now" none="Nobody is due for a follow-up." rows={due.map((b) => ({ key: b.id, href: `/businesses/${b.id}`, main: b.name, side: b.followUpOn === today() ? "Today" : `Was due ${b.followUpOn}`, sub: STAGE_LABEL[b.stage] }))} />
            <List title="New inquiries" none="No new inquiries." rows={fresh.map((q) => ({ key: q.id, href: "/inquiries", main: q.businessName || q.name, side: ago(q.createdAt), sub: q.message }))} />
            <List title="Clients looking at samples" none="Nobody has opened a sample yet." rows={[...feedback.map((f) => ({ key: f.id, href: `/businesses/${f.businessId}`, main: `${f.name} left feedback`, side: ago(f.at), sub: f.body })), ...viewed.map((v) => ({ key: v.id, href: `/businesses/${v.businessId}`, main: v.name, side: v.at ? ago(v.at) : "", sub: `Opened ${v.views} ${v.views === 1 ? "time" : "times"}` }))]} />
            <List title="Best businesses to review" none="Check some websites on the Businesses page to rank them." rows={top.map((b) => ({ key: b.id, href: `/businesses/${b.id}`, main: b.name, side: `${b.score}`, sub: b.audit?.note ?? "" }))} />
          </div>
        </>
      )}
    </>
  );
}

function List({ title, none, rows }: { title: string; none: string; rows: { key: string; href: string; main: string; side: string; sub: string }[] }) {
  return (
    <section>
      <h2>{title}</h2>
      {rows.length ? (
        <ul className="panel mt-2 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.key}>
              <Link href={r.href} className="block px-4 py-3 hover:bg-tint">
                <span className="flex justify-between gap-4"><span className="truncate font-medium">{r.main}</span><span className="shrink-0 text-sm text-soft tabular-nums">{r.side}</span></span>
                <span className="line-clamp-1 text-sm text-soft">{r.sub}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-soft">{none}</p>
      )}
    </section>
  );
}
