import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton, CopyField } from "@/components/bits";
import { ProposalEditor } from "@/components/proposal-editor";
import { ProposalView } from "@/components/proposal-view";
import { getBusiness, getSettings, today } from "@/lib/data";
import { ago, day } from "@/lib/dates";
import { getProposal, proposalUrl } from "@/lib/proposals";
import { deleteProposal, reviseProposal } from "../../proposal-actions";

export const metadata = { title: "Proposal" };

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const p = await getProposal((await params).id);
  const b = p && (await getBusiness(p.businessId));
  if (!p || !b) notFound();
  const { companyName } = await getSettings();
  const ended = p.status === "sent" && p.validUntil < today();
  return (
    <>
      <Link href={`/businesses/${b.id}`} className="text-sm text-soft hover:underline">{b.name}</Link>
      <h1 className="mt-1 mb-6">Proposal</h1>
      {p.status === "draft" ? (
        <ProposalEditor key={p.id} id={p.id} revision={p.revision} business={b.name} company={companyName} initial={{ title: p.title, intro: p.intro, items: p.items, terms: p.terms, validUntil: p.validUntil }} />
      ) : (
        <div className="max-w-2xl">
          <div className="panel mb-8 space-y-4 p-5">
            <p className="font-medium">
              {p.status === "accepted" ? `${p.answeredBy} accepted this on ${day(p.answeredAt!)}.` : p.status === "declined" ? `They said no on ${day(p.answeredAt!)}.` : p.status === "withdrawn" ? "Replaced by a newer proposal." : ended ? "This ran out before they answered." : p.views ? `They've opened it ${p.views} ${p.views === 1 ? "time" : "times"}, last ${ago(p.lastViewedAt!).toLowerCase()}.` : "Send them this link. They haven't opened it yet."}
            </p>
            {p.status === "sent" && <><CopyField value={proposalUrl(p.token)} /><p className="text-sm text-soft">Anyone with the link can read and accept it. If they have a sample link, a button there opens this too.</p></>}
            {p.status !== "accepted" && (
              <div className="flex flex-wrap gap-4">
                <ActionButton confirm={p.status === "sent" ? "Click again. Their link stops until you finish" : undefined} run={reviseProposal.bind(null, p.id)}>Change it</ActionButton>
                <ActionButton className="btn btn-danger" confirm="Click again to delete" run={deleteProposal.bind(null, p.id)}>Delete</ActionButton>
              </div>
            )}
          </div>
          <div className="panel p-5 sm:p-8 [&_h1]:text-2xl"><ProposalView p={p} business={b.name} company={companyName} /></div>
        </div>
      )}
    </>
  );
}
