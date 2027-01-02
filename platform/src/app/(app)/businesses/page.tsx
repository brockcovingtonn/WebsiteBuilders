import { and, asc, count, desc, eq, ilike, isNotNull, isNull, not, or, sql, type SQL } from "drizzle-orm";
import Link from "next/link";
import { BusinessList, CheckWebsites } from "@/components/business-list";
import { isUuid, STAGE_LABEL } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { STAGES, type Stage } from "@/lib/db/schema";
import { hostOf, SEARCH_LIMIT } from "@/lib/util";

export const metadata = { title: "Businesses" };

const PAGE = 50;
const CHECK = 100;
type Query = { search?: string; stage?: string; q?: string; site?: string; reach?: string; license?: string; page?: string };

export default async function Businesses({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const db = await getDb();
  const b = schema.businesses;
  const search = query.search && isUuid(query.search) ? query.search : null;
  const stage = STAGES.includes(query.stage as Stage) ? (query.stage as Stage) : null;
  const page = Math.max(1, Number(query.page) || 1);
  const like = `%${(query.q ?? "").trim().replace(/[%_\\]/g, "\\$&")}%`;

  const where: (SQL | undefined)[] = [
    search ? eq(b.searchId, search) : undefined,
    stage ? eq(b.stage, stage) : sql`${b.stage} <> 'not_a_fit'`,
    query.q?.trim() ? or(ilike(b.name, like), ilike(b.category, like), ilike(b.city, like)) : undefined,
    query.site === "none" ? and(isNull(b.website), b.websiteKnown) : query.site === "look" ? and(isNull(b.website), not(b.websiteKnown)) : query.site === "bad" ? sql`(${b.audit}->>'need')::int >= 20 and ${b.website} is not null` : query.site === "unknown" ? sql`${b.audit}->>'state' = 'unknown'` : undefined,
    query.reach === "email" ? isNotNull(b.email) : query.reach === "phone" ? isNotNull(b.phone) : undefined,
    query.license === "yes" ? sql`${b.licenseNo} <> ''` : undefined,
  ];
  const filter = and(...where);
  const [rows, [total], unchecked, [left], [area]] = await Promise.all([
    db.select().from(b).where(filter).orderBy(sql`${b.score} desc nulls last`, desc(b.confidence), asc(b.name)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ n: count() }).from(b).where(filter),
    db.select({ id: b.id }).from(b).where(and(filter, isNull(b.auditedAt), or(b.websiteKnown, isNotNull(b.website)))).orderBy(sql`${b.website} is not null`, desc(b.confidence)).limit(CHECK),
    db.select({ n: count() }).from(b).where(and(filter, isNull(b.auditedAt), or(b.websiteKnown, isNotNull(b.website)))),
    search ? db.select().from(schema.searches).where(eq(schema.searches.id, search)) : Promise.resolve([]),
  ]);
  const pages = Math.max(1, Math.ceil(total.n / PAGE));
  const link = (p: number) => `/businesses?${new URLSearchParams({ ...Object.fromEntries(Object.entries(query).filter(([, v]) => typeof v === "string" && v)), page: String(p) })}`;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>Businesses</h1>
          <p className="text-soft">
            {total.n.toLocaleString()} {total.n === 1 ? "business" : "businesses"}
            {area && <> within {area.radiusMiles} {area.radiusMiles === 1 ? "mile" : "miles"} of {area.label}. <Link className="link" href="/businesses">Show all areas</Link></>}
          </p>
          {area && area.kept >= SEARCH_LIMIT && <p className="text-sm text-soft">This search reached its limit of {SEARCH_LIMIT.toLocaleString()}, so some were left out. Search a smaller distance to see them all.</p>}
        </div>
        <Link href="/find" className="btn">Find more</Link>
      </div>
      <form className="mt-5 flex flex-wrap items-end gap-3">
        {search && <input type="hidden" name="search" value={search} />}
        <label className="min-w-48 flex-1"><span className="label">Search</span><input name="q" className="field" defaultValue={query.q} placeholder="Name, type or city" /></label>
        <Select name="stage" label="Stage" value={query.stage} options={[["", "All but Not a fit"], ...STAGES.map((s) => [s, STAGE_LABEL[s]] as [string, string])]} />
        <Select name="site" label="Website" value={query.site} options={[["", "Any"], ["none", "None listed"], ["look", "Not looked up yet"], ["bad", "Has clear problems"], ["unknown", "Needs checking by hand"]]} />
        <Select name="reach" label="Contact" value={query.reach} options={[["", "Any"], ["email", "Has email"], ["phone", "Has phone"]]} />
        <Select name="license" label="License" value={query.license} options={[["", "Any"], ["yes", "Licensed contractor"]]} />
        <button className="btn btn-quiet">Apply</button>
      </form>
      <div className="mt-5 space-y-4">
        <CheckWebsites key={unchecked[0]?.id ?? "none"} ids={unchecked.map((u) => u.id)} remaining={left.n} />
        {rows.length ? (
          <BusinessList
            rows={rows.map((r) => ({
              id: r.id, name: r.name, category: r.category, place: r.city ?? "", stage: r.stage, stageLabel: STAGE_LABEL[r.stage], score: r.score,
              note: r.audit?.note ?? null, website: r.website, websiteKnown: r.websiteKnown, host: hostOf(r.website), hasPhone: !!r.phone, hasEmail: !!r.email, doNotContact: r.doNotContact, sample: r.sample,
            }))}
          />
        ) : (
          <p className="text-soft">Nothing matches. Clear a filter, or find more businesses.</p>
        )}
        {pages > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
            {page > 1 && <Link className="link" href={link(page - 1)}>Previous</Link>}
            <span className="tabular-nums">Page {page} of {pages}</span>
            {page < pages && <Link className="link" href={link(page + 1)}>Next</Link>}
          </nav>
        )}
      </div>
    </>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <label>
      <span className="label">{label}</span>
      <select name={name} className="field w-auto" defaultValue={value ?? ""}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
}
