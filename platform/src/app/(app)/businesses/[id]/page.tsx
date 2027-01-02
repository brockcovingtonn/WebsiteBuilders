import { desc, eq, sql } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, CopyField, FollowUp, NoteForm, SaveForm, StagePicker } from "@/components/bits";
import { CheckOne, CreateStarter, Outreach, ShareForm } from "@/components/business-tools";
import { ClientCare } from "@/components/client-care";
import { aiReady } from "@/lib/ai";
import { baseUrl, getBusiness, STAGE_LABEL, today } from "@/lib/data";
import { ago, day, dayOf } from "@/lib/dates";
import { getDb, schema } from "@/lib/db";
import { getContractor, listState } from "@/lib/discovery/contractors";
import { classLabel, isCurrent } from "@/lib/discovery/licenses";
import { priceLine, totals } from "@/lib/proposal";
import { getPackages, proposalUrl } from "@/lib/proposals";
import { TRADES, tradeFor } from "@/lib/site/trades";
import { STAGES, type Business, type Contractor } from "@/lib/db/schema";
import { formatPhone, hostOf } from "@/lib/util";
import { createProposal } from "../../proposal-actions";
import { addNote, confirmNoWebsite, deleteBusiness, deleteNote, revokeShare, saveDetails, setDoNotContact, setFollowUp, setStage } from "../../actions";

const PROPOSAL_LABEL = { draft: "Draft", sent: "Sent", accepted: "Accepted", declined: "Said no", withdrawn: "Replaced" } as const;

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: (await getBusiness((await params).id))?.name ?? "Business" };
}

export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  const b = await getBusiness((await params).id);
  if (!b) notFound();
  const db = await getDb();
  const { activities, users, sites, shares } = schema;
  const [log, siteRows, shareRows, offers, packages, license, list] = await Promise.all([
    db.select({ a: activities, who: users.name }).from(activities).leftJoin(users, eq(users.id, activities.userId)).where(eq(activities.businessId, b.id)).orderBy(desc(activities.createdAt)).limit(200),
    db.select({ id: sites.id, name: sites.name, updatedAt: sites.updatedAt, revision: sites.revision, liveRevision: sites.liveRevision, liveAt: sites.liveAt, toConfirm: sql<number>`jsonb_array_length(${sites.doc}->'toConfirm')` }).from(sites).where(eq(sites.businessId, b.id)).orderBy(desc(sites.createdAt)),
    db.select({ s: shares }).from(shares).innerJoin(sites, eq(sites.id, shares.siteId)).where(eq(sites.businessId, b.id)).orderBy(desc(shares.createdAt)),
    db.select().from(schema.proposals).where(eq(schema.proposals.businessId, b.id)).orderBy(desc(schema.proposals.createdAt)),
    getPackages(),
    getContractor(b.licenseNo),
    listState(),
  ]);
  const now = new Date();
  const live = shareRows.map((r) => r.s).filter((s) => !s.revokedAt && s.expiresAt > now);
  const where = [b.address, b.city, [b.region, b.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const lookup = encodeURIComponent(`${b.name} ${where}`);

  return (
    <>
      <Link href="/businesses" className="text-sm text-soft hover:underline">Businesses</Link>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="break-words">{b.name}</h1>
          <p className="text-soft">{[b.sample && "Sample business", b.category, where].filter(Boolean).join(". ")}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label><span className="label">Stage</span><StagePicker stage={b.stage} stages={STAGES.map((s) => [s, STAGE_LABEL[s]])} change={setStage.bind(null, b.id)} /></label>
        </div>
      </div>
      {!b.doNotContact && <div className="mt-4 max-w-xl"><FollowUp key={`${b.followUpOn} ${b.followUpNote}`} value={b.followUpOn} note={b.followUpNote} change={setFollowUp.bind(null, b.id)} /></div>}
      {b.doNotContact && <p className="error mt-4 flex items-center gap-3">Do not contact this business. <ActionButton className="btn btn-danger" confirm="Click again to allow contact" run={setDoNotContact.bind(null, b.id, false)}>Undo</ActionButton></p>}

      {(b.stage === "client" || siteRows.some((s) => s.liveAt)) && <ClientCare b={b} sites={siteRows} />}

      <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="space-y-8">
          <section>
            <div className="flex items-center justify-between"><h2>Is it a good candidate?</h2>{(b.website || b.websiteKnown) && <CheckOne id={b.id} checked={!!b.audit} />}</div>
            <Fit b={b} />
            {b.licenseNo && <License no={b.licenseNo} c={license} loaded={list.kept > 0} sample={b.sample} />}
            <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {b.website && <a className="link" href={b.website} target="_blank" rel="noreferrer">Open {hostOf(b.website)}</a>}
              <a className="link" href={`https://www.google.com/maps/search/?api=1&query=${lookup}`} target="_blank" rel="noreferrer">See on Google Maps</a>
              <a className="link" href={`https://www.google.com/search?q=${lookup}`} target="_blank" rel="noreferrer">Search the web</a>
              {b.socials.map((s) => <a key={s} className="link" href={s} target="_blank" rel="noreferrer">{hostOf(s)}</a>)}
            </p>
          </section>

          <section>
            <h2>Sample site</h2>
            <div className="panel mt-2 space-y-4 p-4">
              {siteRows.map((s) => (
                <div key={s.id} className="border-b border-line pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div><p className="font-medium">{s.name}</p><p className="text-sm text-soft">Edited {ago(s.updatedAt, true)}</p></div>
                    <Link href={`/builder/${s.id}`} className="btn">Open in builder</Link>
                  </div>
                  <ul className="mt-3 space-y-3">
                    {live.filter((x) => x.siteId === s.id).map((x) => (
                      <li key={x.id} className="text-sm">
                        <CopyField value={`${baseUrl()}/s/${x.token}`} />
                        <p className="mt-1 flex flex-wrap items-center gap-x-3 text-soft">
                          {x.views ? `Opened ${x.views} ${x.views === 1 ? "time" : "times"}, last ${ago(x.lastViewedAt!, true)}` : "Not opened yet"}. Ends {day(x.expiresAt)}{x.passcodeHash ? ". Has a passcode" : ""}.
                          <ActionButton className="btn btn-danger" confirm="Click again to turn it off" run={revokeShare.bind(null, x.id)}>Turn off</ActionButton>
                        </p>
                      </li>
                    ))}
                  </ul>
                  <details className="mt-3"><summary className="text-sm font-medium">Share with the client</summary><div className="mt-3"><ShareForm siteId={s.id} /></div></details>
                </div>
              ))}
              {siteRows.length ? <details><summary className="text-sm font-medium">Start another version</summary><div className="mt-3"><CreateStarter id={b.id} trade={tradeFor(b.category, b.name).id} trades={TRADES.map((t) => [t.id, t.label])} hasWebsite={!!b.website} aiReady={aiReady()} first={false} /></div></details> : <CreateStarter id={b.id} trade={tradeFor(b.category, b.name).id} trades={TRADES.map((t) => [t.id, t.label])} hasWebsite={!!b.website} aiReady={aiReady()} first />}
            </div>
          </section>

          <section>
            <h2>Proposal</h2>
            <div className="panel mt-2 space-y-4 p-4">
              {offers.map((p) => (
                <Link key={p.id} href={`/proposals/${p.id}`} className="block border-b border-line pb-4 hover:underline">
                  <span className="flex justify-between gap-4"><span className="min-w-0 font-medium break-words">{p.title}</span><span className={`shrink-0 text-sm ${p.status === "accepted" ? "font-semibold text-leaf" : "text-soft"}`}>{PROPOSAL_LABEL[p.status]}</span></span>
                  <span className="text-sm text-soft tabular-nums">{p.items.some((i) => i.amount === null) ? "Prices not set yet" : priceLine(totals(p.items))}{p.status === "sent" ? `. ${p.views ? `Opened ${p.views} ${p.views === 1 ? "time" : "times"}` : "Not opened yet"}` : ""}</span>
                </Link>
              ))}
              <p className="text-sm text-soft">{offers.length ? "Sending a new one replaces the one they have." : "A page with what you'll do and what it costs. They can accept it from their phone."}</p>
              <div className="flex flex-wrap gap-2">
                {packages.map((k, n) => <ActionButton key={k.name + n} run={createProposal.bind(null, b.id, n)}>Start from {k.name}</ActionButton>)}
                <ActionButton className={packages.length ? "btn btn-text" : "btn"} run={createProposal.bind(null, b.id, null)}>{packages.length ? "Start blank" : "Write a proposal"}</ActionButton>
              </div>
            </div>
          </section>

          <section>
            <h2>Reach out</h2>
            <div className="panel mt-2 p-4"><Outreach id={b.id} email={b.email} blocked={b.doNotContact} links={[...live.map((s) => ({ url: `${baseUrl()}/s/${s.token}`, label: `Sample, ends ${day(s.expiresAt)}` })), ...offers.filter((p) => p.status === "sent").map((p) => ({ url: proposalUrl(p.token), label: "Proposal" }))]} /></div>
          </section>
        </div>

        <div className="space-y-8">
          <section>
            <h2>Notes and history</h2>
            <div className="mt-2"><NoteForm add={addNote.bind(null, b.id)} /></div>
            <ol className="mt-5 space-y-4">
              {log.map(({ a, who }) => (
                <li key={a.id} className={a.kind === "note" || a.kind === "feedback" || a.kind === "inquiry" ? "panel p-4" : "px-1"}>
                  <p className="flex flex-wrap justify-between gap-x-3 text-sm text-soft">
                    <span>{a.kind === "feedback" ? "From the client" : who ?? "System"}</span>
                    <span className="flex gap-3">{ago(a.createdAt)}{a.kind === "note" && <ActionButton className="text-rust hover:underline" confirm="Click again to delete" run={deleteNote.bind(null, a.id)}>Delete</ActionButton>}</span>
                  </p>
                  <p className="mt-1 break-words whitespace-pre-wrap">{a.kind === "stage" ? `Moved from ${a.body}` : a.body}</p>
                </li>
              ))}
              {!log.length && <li className="text-soft">Nothing yet.</li>}
            </ol>
          </section>

          <section>
            <h2>Details</h2>
            <div className="panel mt-2 p-4">
              <SaveForm action={saveDetails.bind(null, b.id)} className="grid gap-4 sm:grid-cols-2 [&>div:last-child]:sm:col-span-2">
                <Input n="name" l="Business name" v={b.name} wide required />
                <Input n="contactName" l="Contact person" v={b.contactName} />
                <Input n="contactRole" l="Their role" v={b.contactRole} />
                <Input n="phone" l="Phone" v={formatPhone(b.phone)} />
                <Input n="email" l="Email" v={b.email} />
                <Input n="website" l="Website" v={b.website} wide />
                <Input n="category" l="Type of business" v={b.category} />
                <Input n="licenseNo" l="Contractor license number" v={b.licenseNo} />
                <Input n="address" l="Street address" v={b.address} />
                <Input n="city" l="City" v={b.city} />
                <div className="grid grid-cols-2 gap-3"><Input n="region" l="State" v={b.region} /><Input n="postcode" l="ZIP" v={b.postcode} /></div>
                <label className="sm:col-span-2"><span className="label">Anything else to keep on file</span><textarea name="details" rows={4} className="field" defaultValue={b.details ?? ""} placeholder="Where their domain is registered, brand colors, best time to call" /></label>
              </SaveForm>
            </div>
            <div className="mt-3 flex flex-wrap gap-5">
              {!b.doNotContact && <ActionButton className="btn btn-danger" confirm="Click again to confirm" run={setDoNotContact.bind(null, b.id, true)}>Mark do not contact</ActionButton>}
              <ActionButton className="btn btn-danger" confirm="Click again to delete everything" run={deleteBusiness.bind(null, b.id)}>Delete business</ActionButton>
            </div>
            {b.origin === "license" && <p className="mt-3 text-sm text-soft">Listing data: California Contractors State License Board.</p>}
            {b.origin === "directory" && <p className="mt-3 text-sm text-soft">Listing data: Overture Maps Foundation ({b.attribution}).</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function License({ no, c, loaded, sample }: { no: string; c: Contractor | null; loaded: boolean; sample: boolean }) {
  const current = c && isCurrent(c, today());
  const facts: [string, string | null | undefined][] = c ? [
    ["Trades", [...new Set(c.classes.map(classLabel))].join(", ")],
    ["Licensed since", c.issuedOn?.slice(0, 4)],
    ["Expires", c.expiresOn && dayOf(c.expiresOn)],
    ["Set up as", c.entity],
    ["Workers' comp", c.workersComp && (/exempt/i.test(c.workersComp) ? "Exempt, usually because there are no employees" : c.workersComp)],
    ["Also known as", c.otherNames.join(", ")],
    ["Mail goes to", [c.mailingAddress, c.city, c.postcode].filter(Boolean).join(", ")],
  ] : [];
  return (
    <div className="panel mt-3 p-4">
      <p className="flex flex-wrap justify-between gap-x-4"><span className="font-medium">Contractor license #{no}</span>{c && <span className={`text-sm ${current ? "font-semibold text-leaf" : "text-rust"}`}>{current ? "Current" : /^(clear|active)$/i.test(c.status) ? "Expired" : `Not active: ${c.status}`}</span>}</p>
      {c ? (
        <>
          <dl className="mt-2 grid grid-cols-[7.5rem_1fr] gap-x-3 gap-y-1 text-sm">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>
          <p className="mt-2 text-sm text-soft">The mailing address may be a home, so it stays off their sample site.{c.entity === "Sole Owner" && " Sole owners are often listed last name first."}</p>
        </>
      ) : loaded && !sample && <p className="mt-1 text-sm text-soft">Not on the state list you loaded. Check it before you rely on it.</p>}
      {!sample && <a className="link mt-2 inline-block text-sm" href={`https://www.cslb.ca.gov/OnlineServices/CheckLicenseII/LicenseDetail.aspx?LicNum=${encodeURIComponent(no)}`} target="_blank" rel="noreferrer">Check it with the state</a>}
    </div>
  );
}

function Fit({ b }: { b: Business }) {
  if (!b.website && !b.websiteKnown) {
    return (
      <div className="panel mt-2 space-y-3 p-4">
        <p><span className="font-medium">Do they have a website?</span> The state&apos;s list doesn&apos;t say, and no directory listing matched. Search the web, then save the address under Details, or tell us there isn&apos;t one.</p>
        <ActionButton run={confirmNoWebsite.bind(null, b.id)}>They have no website</ActionButton>
      </div>
    );
  }
  if (!b.audit) return <p className="mt-2 text-soft">{b.website ? "Their website hasn't been checked yet." : "No website listed. Run the check to score them."}</p>;
  return (
    <div className="panel mt-2 p-4">
      <div className="flex items-baseline gap-3">
        <span className="text-4xl font-semibold tabular-nums">{b.score ?? "?"}</span>
        <span><span className="font-medium">{b.audit.note}</span><br /><span className="text-sm text-soft">{b.score === null ? "Not scored. Look at the site and decide." : "Opportunity score out of 100"}</span></span>
      </div>
      {!!b.audit.findings.length && b.audit.state === "ok" && <ul className="mt-3 list-disc space-y-1 pl-5">{b.audit.findings.map((f) => <li key={f}>{f}</li>)}</ul>}
      {(b.audit.state === "none" || b.audit.state === "social_only") && <p className="note mt-3">The directory can miss a website. Search the web before you reach out.</p>}
      {!!b.scoreReasons.length && (
        <details className="mt-3 text-sm">
          <summary className="font-medium">How it was scored</summary>
          <ul className="mt-2 space-y-1">{b.scoreReasons.map((r) => <li key={r.text} className="flex justify-between gap-4"><span>{r.text}</span><span className="tabular-nums">+{r.points}</span></li>)}</ul>
        </details>
      )}
      <p className="mt-3 text-sm text-soft">{[b.audit.platform && `Built with ${b.audit.platform}`, b.auditedAt && `Checked ${ago(b.auditedAt, true)}`].filter(Boolean).join(". ")}</p>
    </div>
  );
}

function Input({ n, l, v, wide, ...rest }: { n: string; l: string; v: string | number | null; wide?: boolean; type?: string; required?: boolean }) {
  return <label className={wide ? "sm:col-span-2" : ""}><span className="label">{l}</span><input name={n} className="field" defaultValue={v ?? ""} {...rest} /></label>;
}
