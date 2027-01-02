import { eq, sql } from "drizzle-orm";
import { AuthForm, AuthPage } from "@/components/auth-form";
import { ShareView } from "@/components/share-view";
import { currentUser } from "@/lib/auth";
import { getSettings } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { currentProposalToken } from "@/lib/proposals";
import { isUnlocked, openShare } from "@/lib/shares";
import { sendFeedback, unlock } from "./actions";

export const metadata = { title: { absolute: "Your sample website" }, referrer: "no-referrer" as const };

export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [found, { companyName }] = await Promise.all([openShare(token), getSettings()]);
  if (!found) return <AuthPage title="This link has ended" intro="Ask whoever sent it to you for a new one.">{null}</AuthPage>;
  if (!(await isUnlocked(found.share))) {
    return (
      <AuthPage title="Enter your passcode" intro={`${companyName} sent you a private sample website. The passcode came with the link.`}>
        <AuthForm action={unlock.bind(null, token)} submit="See the sample" fields={[{ name: "passcode", label: "Passcode", autoComplete: "off" }]} />
      </AuthPage>
    );
  }
  // The team's own visits don't count as the client looking.
  if (!(await currentUser())) {
    await (await getDb()).update(schema.shares).set({ views: sql`${schema.shares.views} + 1`, lastViewedAt: new Date() }).where(eq(schema.shares.id, found.share.id));
  }
  const offer = await currentProposalToken(found.site.businessId);
  return <ShareView token={token} proposal={offer && `/p/${offer}`} business={found.site.doc.businessName} company={companyName} feedback={sendFeedback.bind(null, token)} />;
}
