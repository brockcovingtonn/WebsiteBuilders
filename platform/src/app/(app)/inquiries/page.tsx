import { desc, eq, ilike, or, sql } from "drizzle-orm";
import Link from "next/link";
import { ActionButton } from "@/components/bits";
import { getDb, schema } from "@/lib/db";
import type { Inquiry } from "@/lib/db/schema";
import { ago } from "@/lib/dates";
import { formatPhone, hostOf } from "@/lib/util";
import { inquiryToBusiness, setInquiryStatus } from "../actions";

export const metadata = { title: "Inquiries" };

const TABS = [["new", "New"], ["handled", "Handled"], ["spam", "Spam"]] as const;

export default async function Inquiries({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const status = TABS.find(([v]) => v === show)?.[0] ?? "new";
  const db = await getDb();
  const rows = await db.select().from(schema.inquiries).where(eq(schema.inquiries.status, status)).orderBy(desc(schema.inquiries.createdAt)).limit(200);
  const matches = new Map(await Promise.all(rows.filter((q) => !q.businessId).map(async (q) => [q.id, await findMatch(q)] as const)));

  return (
    <>
      <h1>Inquiries</h1>
      <div className="mt-4 flex gap-1 border-b border-line">
        {TABS.map(([v, l]) => (
          <Link key={v} href={`/inquiries?show=${v}`} aria-current={v === status ? "page" : undefined} className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${v === status ? "border-leaf text-ink" : "border-transparent text-soft hover:text-ink"}`}>{l}</Link>
        ))}
      </div>
      {!rows.length && <p className="mt-6 text-soft">{status === "new" ? "No new inquiries. Messages from your website's contact form land here." : "Nothing here."}</p>}
      <ul className="mt-5 space-y-4">
        {rows.map((q) => {
          const match = matches.get(q.id);
          return (
            <li key={q.id} className="panel p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h2>{q.name}{q.businessName && <span className="font-normal text-soft">, {q.businessName}</span>}</h2>
                <span className="text-sm text-soft">{ago(q.createdAt)}</span>
              </div>
              <p className="mt-1 flex flex-wrap gap-x-4 text-sm">
                <a className="link" href={`mailto:${q.email}`}>{q.email}</a>
                {q.phone && <a className="link" href={`tel:${q.phone}`}>{formatPhone(q.phone)}</a>}
                {q.website && <a className="link" href={q.website} target="_blank" rel="noreferrer">{hostOf(q.website)}</a>}
              </p>
              {(q.service || q.budget) && <p className="mt-2 text-sm text-soft">{[q.service && `Wants: ${q.service}`, q.budget && `Budget: ${q.budget}`].filter(Boolean).join(". ")}</p>}
              <p className="mt-3 max-w-prose whitespace-pre-wrap">{q.message}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {q.businessId ? (
                  <Link className="btn btn-quiet" href={`/businesses/${q.businessId}`}>Open client record</Link>
                ) : (
                  <>
                    {match && <ActionButton className="btn" run={inquiryToBusiness.bind(null, q.id, match.id)}>Add to {match.name}</ActionButton>}
                    <ActionButton className={match ? "btn btn-quiet" : "btn"} run={inquiryToBusiness.bind(null, q.id, undefined)}>Create client record</ActionButton>
                  </>
                )}
                {status === "new" && <ActionButton run={setInquiryStatus.bind(null, q.id, "handled")}>Mark handled</ActionButton>}
                {status !== "spam" && !q.businessId && <ActionButton className="btn btn-text" run={setInquiryStatus.bind(null, q.id, "spam")}>Spam</ActionButton>}
                {status !== "new" && <ActionButton className="btn btn-text" run={setInquiryStatus.bind(null, q.id, "new")}>Move back to New</ActionButton>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** A business we already have with the same email, phone or website. */
async function findMatch(q: Inquiry) {
  const b = schema.businesses;
  const digits = q.phone?.replace(/\D/g, "").slice(-10);
  const host = hostOf(q.website).replace(/[%_\\]/g, "\\$&");
  const [row] = await (await getDb())
    .select({ id: b.id, name: b.name })
    .from(b)
    .where(or(eq(b.email, q.email.toLowerCase()), digits?.length === 10 ? sql`right(regexp_replace(${b.phone}, '\\D', '', 'g'), 10) = ${digits}` : undefined, host ? or(ilike(b.website, `%//${host}/%`), ilike(b.website, `%//www.${host}/%`)) : undefined))
    .limit(1);
  return row;
}
