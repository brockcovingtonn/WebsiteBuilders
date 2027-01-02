import { AuthPage } from "@/components/auth-form";
import { ClientPage } from "@/components/client-page";
import { getRequests, getSteps, mainSite, openClient } from "@/lib/clients";
import { getSettings } from "@/lib/data";
import { day, dayOf } from "@/lib/dates";
import { currentShareToken } from "@/lib/proposals";
import { finishStep, sendRequest } from "./actions";

export const metadata = { title: { absolute: "Your website" }, referrer: "no-referrer" as const, robots: { index: false, follow: false } };

export default async function ClientHome({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [b, { companyName }] = await Promise.all([openClient(token), getSettings()]);
  if (!b) return <AuthPage title="This page isn't available" intro="Ask whoever sent it to you for a new link.">{null}</AuthPage>;
  const [site, steps, asks, sample] = await Promise.all([mainSite(b.id), getSteps(b.id), getRequests(b.id), currentShareToken(b.id)]);
  const live = site?.liveAt ? (b.domain && b.domainSeenAt ? { href: `https://${b.domain}`, label: b.domain } : { href: `/live/${site.id}`, label: "Open your website" }) : null;
  return (
    <ClientPage
      token={token}
      business={b.name}
      company={companyName}
      live={live}
      sample={live || !sample ? null : `/s/${sample}`}
      steps={steps.filter((s) => s.forClient).map((s) => ({ id: s.id, text: s.text, done: !!s.doneAt }))}
      requests={asks.map((r) => ({ id: r.id, body: r.body, photos: r.photos, status: r.status, reply: r.reply, sent: day(r.createdAt) }))}
      plan={{ name: b.plan, monthly: b.monthlyFee, renews: b.renewalDate && dayOf(b.renewalDate), domain: b.domain, domainRenews: b.domainRenewsOn && dayOf(b.domainRenewsOn) }}
      photos={!!site}
      send={sendRequest.bind(null, token)}
      finish={finishStep.bind(null, token)}
    />
  );
}
