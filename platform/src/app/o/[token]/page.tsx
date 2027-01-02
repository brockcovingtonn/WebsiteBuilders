import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth-form";
import { getSettings, logActivity } from "@/lib/data";
import { getDb, schema } from "@/lib/db";

export const metadata = { title: { absolute: "Stop emails" } };

/** Asks for a click because mail scanners open every link in a message. */
export default async function OptOut({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ done?: string }> }) {
  const { token } = await params;
  const { companyName } = await getSettings();
  if ((await searchParams).done) return <AuthPage title="You won't hear from us again" intro={`${companyName} has been told not to contact you.`}>{null}</AuthPage>;

  async function stop() {
    "use server";
    const db = await getDb();
    const [b] = await db.select({ id: schema.businesses.id, off: schema.businesses.doNotContact }).from(schema.businesses).where(eq(schema.businesses.optOutToken, token));
    if (b && !b.off) {
      await db.update(schema.businesses).set({ doNotContact: true, followUpOn: null, updatedAt: new Date() }).where(eq(schema.businesses.id, b.id));
      await logActivity({ businessId: b.id, kind: "optout", body: "Asked not to be contacted, using the link in an email" });
    }
    redirect(`/o/${token}?done=1`);
  }
  return (
    <AuthPage title="Stop hearing from us?" intro={`${companyName} won't contact you again.`}>
      <form action={stop}><button className="btn w-full">Stop contacting me</button></form>
    </AuthPage>
  );
}
