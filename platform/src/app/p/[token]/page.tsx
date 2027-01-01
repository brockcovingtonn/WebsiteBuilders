import { eq, sql } from "drizzle-orm";
import { AuthPage } from "@/components/auth-form";
import { ProposalAnswer } from "@/components/proposal-answer";
import { ProposalView } from "@/components/proposal-view";
import { currentUser } from "@/lib/auth";
import { getSettings, today } from "@/lib/data";
import { day } from "@/lib/dates";
import { getDb, schema } from "@/lib/db";
import { currentShareToken, openProposal } from "@/lib/proposals";
import { answerProposal } from "./actions";

export const metadata = { title: { absolute: "Your proposal" }, referrer: "no-referrer" as const, robots: { index: false, follow: false } };

export default async function ProposalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [found, { companyName }, user] = await Promise.all([openProposal(token), getSettings(), currentUser()]);
  if (!found) return <AuthPage title="This proposal isn't available" intro="It may be getting an update. Ask whoever sent it to you.">{null}</AuthPage>;
  const { proposal: p, business } = found;
  const sample = await currentShareToken(business.id);
  // The team's own visits don't count as the client reading it.
  if (!user && p.status === "sent") {
    await (await getDb()).update(schema.proposals).set({ views: sql`${schema.proposals.views} + 1`, lastViewedAt: new Date() }).where(eq(schema.proposals.id, p.id));
  }
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:py-16">
      {p.status === "accepted" && (
        <div role="status" className="mb-10 rounded-lg bg-leaf p-5 text-white sm:p-6">
          <p className="text-xl font-semibold">You&apos;re all set{p.answeredBy ? `, ${p.answeredBy.split(" ")[0]}` : ""}</p>
          <p className="mt-1">Accepted by {p.answeredBy} on {day(p.answeredAt!)}. {companyName} will be in touch with the agreement and next steps.</p>
          {business.stage === "client" && business.clientToken && <p className="mt-3"><a className="font-semibold underline underline-offset-4" href={`/c/${business.clientToken}`}>See what we need from you</a></p>}
        </div>
      )}
      {p.status === "declined" && <p role="status" className="note mb-10">You said no to this for now. If you change your mind, just get in touch with {companyName}.</p>}
      <ProposalView p={p} business={business.name} company={companyName}>
        {sample && <p className="mt-3"><a className="link" href={`/s/${sample}`}>See your sample website</a></p>}
        {p.status === "sent" && (p.validUntil < today() ? <p className="note mt-8">This proposal has ended. Ask {companyName} for an updated one.</p> : <ProposalAnswer business={business.name} company={companyName} accept={answerProposal.bind(null, token, p.revision, "accepted")} decline={answerProposal.bind(null, token, p.revision, "declined")} />)}
      </ProposalView>
    </main>
  );
}
