import { and, count, eq, lte, notInArray } from "drizzle-orm";
import { logout } from "@/app/auth-actions";
import { ActionButton } from "@/components/bits";
import { Nav } from "@/components/nav";
import { requireUser } from "@/lib/auth";
import { newRequests } from "@/lib/clients";
import { getSettings, today } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import { hasSample } from "@/lib/sample";
import { removeSampleData } from "./sample-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const [{ companyName }, [fresh], [due], sample, asks] = await Promise.all([
    getSettings(),
    db.select({ n: count() }).from(schema.inquiries).where(eq(schema.inquiries.status, "new")),
    db.select({ n: count() }).from(schema.businesses).where(and(lte(schema.businesses.followUpOn, today()), notInArray(schema.businesses.stage, ["lost", "not_a_fit"]))),
    hasSample(),
    newRequests(),
  ]);
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[13.5rem_1fr]">
      <header className="border-b border-line bg-white p-3 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-b-0 md:p-4">
        <p className="mb-2 truncate px-3 font-semibold md:mt-1 md:mb-5">{companyName}</p>
        <Nav
          items={[
            { href: "/", label: "Today", count: due.n },
            { href: "/pipeline", label: "Pipeline" },
            { href: "/clients", label: "Clients", count: asks },
            { href: "/inquiries", label: "Inquiries", count: fresh.n },
            { href: "/find", label: "Find businesses" },
            { href: "/businesses", label: "Businesses" },
            { href: "/settings", label: "Settings" },
          ]}
        />
        <form action={logout} className="mt-auto hidden px-3 pt-6 text-sm text-soft md:block">
          <p className="truncate">{user.name}</p>
          <button className="underline underline-offset-4 hover:text-ink">Sign out</button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-9">
        {sample && <div className="note mb-6 flex flex-wrap items-center justify-between gap-x-4">You&apos;re looking at made-up sample businesses. <ActionButton className="min-h-8 font-semibold underline underline-offset-4" confirm="Click again to remove them all" run={removeSampleData}>Remove sample data</ActionButton></div>}
        {children}
      </main>
    </div>
  );
}
