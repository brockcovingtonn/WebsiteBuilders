import Link from "next/link";
import { FollowUpButtons, StagePicker } from "@/components/bits";
import { STAGE_LABEL, today } from "@/lib/data";
import { dueLabel } from "@/lib/dates";
import { STAGES, type Stage } from "@/lib/db/schema";
import { leads, type Lead } from "@/lib/pipeline-data";
import { dollars, priceLine } from "@/lib/proposal";
import { finishFollowUp, setStage } from "../actions";

export const metadata = { title: "Pipeline" };

const OPEN = ["good_fit", "contacted", "talking", "proposal"] as const satisfies Stage[];
const EMPTY: Record<(typeof OPEN)[number], string> = {
  good_fit: "Mark businesses as a good fit to start working on them.",
  contacted: "Nobody is waiting to hear from you.",
  talking: "No conversations going right now.",
  proposal: "No proposals out.",
};

export default async function Pipeline() {
  const all = await leads([...OPEN, "client"]);
  const of = (s: Stage) => all.filter((l) => l.b.stage === s);
  const clients = of("client");
  const sum = (list: Lead[], k: "once" | "month") => list.reduce((n, l) => n + (l.offer?.[k] ?? (k === "once" ? l.b.setupFee : l.b.monthlyFee) ?? 0), 0);
  const out = of("proposal");
  const paying = clients.reduce((n, l) => n + (l.b.monthlyFee ?? 0), 0);

  return (
    <>
      <h1>Pipeline</h1>
      {!all.length ? (
        <p className="mt-3 max-w-prose text-soft">Nothing here yet. Mark a business as a good fit on the <Link className="link" href="/businesses">Businesses</Link> page and it shows up here with what to do next.</p>
      ) : (
        <>
          <p className="mt-1 text-soft">
            {clients.length} {clients.length === 1 ? "client" : "clients"}{paying ? ` paying ${dollars(paying)} a month` : ""}. {out.length ? `${out.length} ${out.length === 1 ? "proposal" : "proposals"} out, worth ${priceLine({ once: sum(out, "once"), month: sum(out, "month") })}.` : "No proposals out."}
          </p>
          <nav aria-label="Stages" className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
            {[...OPEN, "client" as const].map((s) => <a key={s} href={`#${s}`} className="btn btn-quiet btn-sm shrink-0">{STAGE_LABEL[s]} <span className="text-soft tabular-nums">{of(s).length}</span></a>)}
          </nav>
          <div className="mt-6 grid items-start gap-8 lg:grid-cols-4 lg:gap-4">
            {OPEN.map((s) => <Column key={s} stage={s} list={of(s)} empty={EMPTY[s]} />)}
          </div>
          <div className="mt-10"><Column stage="client" list={clients} empty="Your first client will show up here." wide /></div>
        </>
      )}
    </>
  );
}

function Column({ stage, list, empty, wide }: { stage: Stage; list: Lead[]; empty: string; wide?: boolean }) {
  return (
    <section id={stage} className="min-w-0 scroll-mt-4">
      <h2 className="flex items-baseline justify-between border-b-2 border-ink pb-2">{STAGE_LABEL[stage]}<span className="font-normal text-soft tabular-nums">{list.length}</span></h2>
      {list.length ? <ul className={`mt-3 grid gap-3 ${wide ? "sm:grid-cols-2 lg:grid-cols-4" : ""}`}>{list.map((l) => <Card key={l.b.id} lead={l} />)}</ul> : <p className="mt-3 text-sm text-soft">{empty}</p>}
    </section>
  );
}

function Card({ lead: { b, step, offer } }: { lead: Lead }) {
  const due = b.followUpOn && b.followUpOn <= today() ? b.followUpOn : null;
  const fees = offer ?? (b.setupFee || b.monthlyFee ? { once: b.setupFee ?? 0, month: b.monthlyFee ?? 0 } : null);
  return (
    <li className="panel min-w-0 p-4">
      <Link href={`/businesses/${b.id}`} className="block font-medium break-words hover:underline">{b.name}</Link>
      <p className="truncate text-sm text-soft">{[b.category, b.city].filter(Boolean).join(", ")}</p>
      <p className={`mt-3 text-sm break-words ${step.now ? "font-medium" : "text-soft"}`}>{step.text}</p>
      {due && <p className={`text-sm ${due < today() ? "text-rust" : "text-soft"}`}>{dueLabel(due, today())}</p>}
      {fees && <p className="mt-2 text-sm text-soft tabular-nums">{priceLine(fees)}</p>}
      {due && <div className="mt-3"><FollowUpButtons done={finishFollowUp.bind(null, b.id, null)} later={finishFollowUp.bind(null, b.id, 7)} /></div>}
      <div className="mt-3"><StagePicker small label={`Stage of ${b.name}`} stage={b.stage} stages={STAGES.map((s) => [s, STAGE_LABEL[s]])} change={setStage.bind(null, b.id)} /></div>
    </li>
  );
}
