import { asc, count, sql, sum } from "drizzle-orm";
import { logout } from "@/app/auth-actions";
import { ActionButton, SaveForm } from "@/components/bits";
import { PackageEditor } from "@/components/proposal-editor";
import { aiReady, MODELS, PRICES } from "@/lib/ai";
import { getSettings } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { getPackages } from "@/lib/proposals";
import { hasSample } from "@/lib/sample";
import { loadSampleData } from "../sample-actions";
import { inviteTeammate, saveSettings } from "../actions";

export const metadata = { title: "Settings" };

export default async function Settings() {
  const db = await getDb();
  const u = schema.aiUsage;
  const [settings, team, usage, packages, sample] = await Promise.all([
    getSettings(),
    db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email }).from(schema.users).orderBy(asc(schema.users.createdAt)),
    db.select({ task: u.task, model: u.model, n: count(), input: sum(u.inputTokens), output: sum(u.outputTokens) }).from(u).where(sql`${u.createdAt} > now() - interval '30 days'`).groupBy(u.task, u.model),
    getPackages(),
    hasSample(),
  ]);
  const cost = (r: (typeof usage)[number]) => {
    const p = PRICES[r.model];
    return p ? (Number(r.input) * p.input + Number(r.output) * p.output) / 1e6 : null;
  };
  return (
    <div className="max-w-2xl space-y-10">
      <h1>Settings</h1>
      <section>
        <h2>Your business</h2>
        <SaveForm action={saveSettings} className="mt-3 space-y-4">
          <label className="block"><span className="label">Business name</span><input name="companyName" className="field" defaultValue={settings.companyName} required /></label>
          <label className="block"><span className="label">Mailing address</span><input name="postalAddress" className="field" defaultValue={settings.postalAddress} /><span className="mt-1 block text-sm text-soft">US law requires a real mailing address on every sales email. A PO box works.</span></label>
        </SaveForm>
      </section>
      <section>
        <h2>Packages</h2>
        <p className="mt-1 text-soft">What you sell. Each one fills in a new proposal, and you can change anything before sending it. Only your team sees this list.</p>
        <PackageEditor initial={packages} />
        <SaveForm action={saveSettings} className="mt-6 space-y-3">
          <label className="block"><span className="label">“Good to know” text for new proposals</span><textarea name="proposalTerms" rows={4} className="field" defaultValue={settings.proposalTerms} placeholder="What isn't included, how long it takes, how to cancel" /></label>
        </SaveForm>
      </section>
      <section>
        <h2>Launch checklist</h2>
        <p className="mt-1 text-soft">What every new client starts with. One step per line. Start a line with “Client:” when it&apos;s theirs to do, and it shows on their private page.</p>
        <SaveForm action={saveSettings} className="mt-3 space-y-3">
          <label className="block"><span className="sr-only">Steps</span><textarea name="launchSteps" rows={13} className="field" defaultValue={settings.launchSteps} /><span className="mt-1 block text-sm text-soft">Changes apply to clients who start after you save.</span></label>
        </SaveForm>
      </section>
      <section>
        <h2>Team</h2>
        <ul className="panel mt-3 divide-y divide-line">{team.map((t) => <li key={t.id} className="px-4 py-3"><span className="font-medium">{t.name}</span> <span className="text-soft">{t.email}</span></li>)}</ul>
        <SaveForm action={inviteTeammate} submit="Create invitation link" className="mt-4 space-y-3">
          <label className="block"><span className="label">Invite someone by email</span><input name="email" type="email" className="field" required /><span className="mt-1 block text-sm text-soft">You&apos;ll get a link to send them. It works once, for three days.</span></label>
        </SaveForm>
      </section>
      <section>
        <h2>AI</h2>
        {aiReady() ? (
          <>
            <p className="mt-1 text-soft">New samples use {MODELS.compose}. Edits use {MODELS.edit} and emails use {MODELS.outreach}, which cost less.</p>
            {usage.length ? (
              <table className="panel mt-3 w-full border-separate border-spacing-0 text-left text-sm">
                <thead><tr className="text-soft">{["Last 30 days", "Model", "Times", "About"].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>{usage.map((r) => { const c = cost(r); return <tr key={r.task + r.model} className="[&>td]:border-t [&>td]:border-line [&>td]:px-4 [&>td]:py-2"><td>{r.task}</td><td>{r.model}</td><td className="tabular-nums">{r.n}</td><td className="tabular-nums">{c === null ? "Unknown" : `$${c.toFixed(2)}`}</td></tr>; })}</tbody>
              </table>
            ) : <p className="mt-2 text-soft">Nothing used in the last 30 days.</p>}
          </>
        ) : (
          <p className="note mt-2">AI is off. Set ANTHROPIC_API_KEY on the server to turn on AI site writing, editing and email drafts.</p>
        )}
      </section>
      {!sample && (
        <section>
          <h2>Sample data</h2>
          <p className="mt-1 mb-3 text-soft">Adds a handful of made-up businesses so you can try everything. They&apos;re labeled, and one click removes them.</p>
          <ActionButton run={loadSampleData}>Add sample data</ActionButton>
        </section>
      )}
      <form action={logout} className="md:hidden"><button className="btn btn-quiet">Sign out</button></form>
    </div>
  );
}
