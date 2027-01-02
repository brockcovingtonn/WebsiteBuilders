import { ActionButton, CopyField, SaveForm } from "@/components/bits";
import { AddStep, NewRequest, RequestCard, StepBox } from "@/components/care-tools";
import { addRequest, addStep, answerRequest, beginLaunch, closeClientPage, goLive, newClientLink, removeStep, renewed, savePlan, takeDown, tickStep } from "@/app/(app)/client-actions";
import { RENEWAL_LABEL, renewalsDue } from "@/lib/care";
import { clientUrl, getRequests, getSteps } from "@/lib/clients";
import { baseUrl, today } from "@/lib/data";
import { ago, day, dayOf } from "@/lib/dates";
import type { Business } from "@/lib/db/schema";

type Site = { id: string; name: string; revision: number; liveRevision: number | null; liveAt: Date | null; toConfirm: number };

/** Everything after a client says yes: launch, change requests, the live site and the plan. */
export async function ClientCare({ b, sites }: { b: Business; sites: Site[] }) {
  const [steps, asks] = await Promise.all([getSteps(b.id), getRequests(b.id)]);
  const done = steps.filter((s) => s.doneAt).length;
  const open = asks.filter((r) => r.status === "new" || r.status === "doing");
  const closed = asks.filter((r) => r.status === "done" || r.status === "declined");
  const launched = steps.length > 0 && done === steps.length;
  const list = (
    <>
      <ul className="divide-y divide-line">{steps.map((s) => <StepBox key={s.id} text={s.text} forClient={s.forClient} done={!!s.doneAt} tick={tickStep.bind(null, s.id)} remove={removeStep.bind(null, s.id)} />)}</ul>
      <AddStep add={addStep.bind(null, b.id)} />
    </>
  );
  return (
    <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="space-y-8">
        <section>
          <div className="flex items-baseline justify-between gap-4"><h2>Launch checklist</h2>{!!steps.length && <span className="text-sm text-soft tabular-nums">{done} of {steps.length} done</span>}</div>
          <div className="panel mt-2 px-4 py-2">
            {!steps.length ? <div className="py-2"><p className="mb-3 text-soft">The steps from a yes to a live site. Some are theirs and show on their page.</p><ActionButton run={beginLaunch.bind(null, b.id)}>Start the checklist</ActionButton></div> : launched ? <details className="py-1"><summary className="font-medium text-leaf">All done</summary>{list}</details> : list}
          </div>
        </section>
        <section>
          <h2>Live site</h2>
          <div className="panel mt-2 space-y-4 p-4">
            {!sites.length && <p className="text-soft">Make a site first, under Sample site.</p>}
            {[...sites].sort((x, y) => Number(!!y.liveAt) - Number(!!x.liveAt)).map((s) => <LiveRow key={s.id} s={s} several={sites.length > 1} other={sites.some((x) => x.liveAt && x.id !== s.id)} />)}
            <Domain b={b} live={sites.some((s) => s.liveAt)} />
          </div>
        </section>
        <section>
          <h2>Plan and renewals</h2>
          <div className="panel mt-2 p-4">
            {renewalsDue(b, today(), 60).map((r) => (
              <p key={r.kind} className="note mb-4 flex flex-wrap items-center justify-between gap-x-4">{RENEWAL_LABEL[r.kind]} {dayOf(r.on)}<ActionButton className="min-h-8 font-semibold underline underline-offset-4" run={renewed.bind(null, b.id, r.kind)}>Renewed for a year</ActionButton></p>
            ))}
            <SaveForm key={`${b.renewalDate} ${b.domainRenewsOn}`} action={savePlan.bind(null, b.id)} className="grid gap-4 sm:grid-cols-2 [&>div:last-child]:sm:col-span-2">
              <Input n="plan" l="Plan" v={b.plan} />
              <Input n="renewalDate" l="Plan renews on" v={b.renewalDate} type="date" />
              <Input n="setupFee" l="Setup fee ($)" v={b.setupFee} inputMode="numeric" />
              <Input n="monthlyFee" l="Monthly fee ($)" v={b.monthlyFee} inputMode="numeric" />
              <Input n="domain" l="Their web address" v={b.domain} placeholder="example.com" autoCapitalize="none" />
              <Input n="domainRenewsOn" l="Address renews on" v={b.domainRenewsOn} type="date" />
            </SaveForm>
          </div>
        </section>
      </div>

      <div className="space-y-8">
        <section>
          <div className="flex items-baseline justify-between gap-4"><h2>Change requests</h2>{!!open.length && <span className="text-sm text-soft">{open.length} open</span>}</div>
          <ul className="mt-2 space-y-3">{open.map((r) => <RequestCard key={`${r.id}${r.status}`} r={{ body: r.body, photos: r.photos, status: r.status, reply: r.reply, when: ago(r.createdAt) }} answer={answerRequest.bind(null, r.id)} />)}</ul>
          {!open.length && <p className="text-soft">Nothing waiting.</p>}
          <NewRequest add={addRequest.bind(null, b.id)} />
          {!!closed.length && <details className="mt-3"><summary className="text-sm font-medium">Finished ({closed.length})</summary><ul className="mt-3 space-y-3">{closed.map((r) => <RequestCard key={`${r.id}${r.status}`} r={{ body: r.body, photos: r.photos, status: r.status, reply: r.reply, when: ago(r.createdAt) }} answer={answerRequest.bind(null, r.id)} />)}</ul></details>}
        </section>
        {b.stage === "client" && (
          <section>
            <h2>Their private page</h2>
            <div className="panel mt-2 space-y-3 p-4 text-sm">
              {b.clientToken ? (
                <>
                  <p>Send them this link. They can ask for changes, add photos and see what you need from them.</p>
                  <CopyField value={clientUrl(b.clientToken)} />
                  <p className="flex flex-wrap gap-x-5"><a className="link inline-flex min-h-8 items-center" href={`/c/${b.clientToken}`} target="_blank">Open it</a><ActionButton className="btn btn-text" confirm="Click again. The old link stops working" run={newClientLink.bind(null, b.id)}>Make a new link</ActionButton><ActionButton className="btn btn-danger" confirm="Click again to turn it off" run={closeClientPage.bind(null, b.id)}>Turn off</ActionButton></p>
                </>
              ) : <><p>A page where they can ask for changes, add photos and see what you need from them.</p><ActionButton run={newClientLink.bind(null, b.id)}>Turn on their page</ActionButton></>}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function LiveRow({ s, several, other }: { s: Site; several: boolean; other: boolean }) {
  const waiting = s.liveAt && s.revision > (s.liveRevision ?? 0);
  const warn = s.toConfirm ? `${s.toConfirm} ${s.toConfirm === 1 ? "fact isn't" : "facts aren't"} confirmed. Click again to go live` : other ? "Click again to replace the live one" : undefined;
  return (
    <div className="border-b border-line pb-4">
      {several && <p className="font-medium">{s.name}</p>}
      {s.liveAt ? (
        <>
          <p><span className="font-semibold text-leaf">Live</span> since {day(s.liveAt)}. {waiting ? "You've made edits that visitors can't see yet." : "Visitors see your latest version."}</p>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            {waiting && <ActionButton className="btn" confirm={warn} run={goLive.bind(null, s.id)}>Update the live site</ActionButton>}
            <a className="link" href={`/live/${s.id}`} target="_blank">Open it</a>
            <ActionButton className="btn btn-danger" confirm="Click again to take it down" run={takeDown.bind(null, s.id)}>Take it down</ActionButton>
          </p>
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-soft">Not live. {s.toConfirm ? `${s.toConfirm} ${s.toConfirm === 1 ? "fact" : "facts"} still to confirm in the builder.` : ""}</p>
          <ActionButton className={other ? "btn btn-quiet" : "btn"} confirm={warn} run={goLive.bind(null, s.id)}>Put this site live</ActionButton>
        </div>
      )}
    </div>
  );
}

function Domain({ b, live }: { b: Business; live: boolean }) {
  const hosted = !/\/\/localhost[:/]?/.test(baseUrl());
  if (!b.domain) return <p className="text-sm text-soft">No web address saved. Add it under Plan and renewals.</p>;
  if (b.domainSeenAt) return <p className="text-sm"><a className="link font-medium" href={`https://${b.domain}`} target="_blank" rel="noreferrer">{b.domain}</a> is connected{live ? "" : ", but no site is live, so visitors see nothing there"}.</p>;
  return (
    <div className="text-sm">
      <p><span className="font-medium">{b.domain}</span> isn&apos;t connected yet.</p>
      {hosted ? (
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-soft">
          <li>In your hosting account, add {b.domain} as a custom domain. The www version comes with it.</li>
          <li>It shows you the records to add. Add them where the address is registered, and leave any email (MX) records alone.</li>
          <li>Open {b.domain}. This changes to connected after the first visit.</li>
        </ol>
      ) : <p className="mt-1 text-soft">You can connect it once the platform has its own hosting.</p>}
    </div>
  );
}

function Input({ n, l, v, ...rest }: { n: string; l: string; v: string | number | null } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label><span className="label">{l}</span><input name={n} className="field" defaultValue={v ?? ""} {...rest} /></label>;
}
