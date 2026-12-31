import { and, count, eq, lte, notInArray } from "drizzle-orm";
import { logout } from "@/app/auth-actions";
import { Nav } from "@/components/nav";
import { requireUser } from "@/lib/auth";
import { getSettings, today } from "@/lib/data";
import { getDb, schema } from "@/lib/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const db = await getDb();
  const [{ companyName }, [fresh], [due]] = await Promise.all([
    getSettings(),
    db.select({ n: count() }).from(schema.inquiries).where(eq(schema.inquiries.status, "new")),
    db.select({ n: count() }).from(schema.businesses).where(and(lte(schema.businesses.followUpOn, today()), notInArray(schema.businesses.stage, ["lost", "not_a_fit"]))),
  ]);
  return (
    <div className="md:grid md:min-h-dvh md:grid-cols-[13.5rem_1fr]">
      <header className="border-b border-line bg-white p-3 md:sticky md:top-0 md:flex md:h-dvh md:flex-col md:border-r md:border-b-0 md:p-4">
        <p className="mb-2 truncate px-3 font-semibold md:mt-1 md:mb-5">{companyName}</p>
        <Nav
          items={[
            { href: "/", label: "Today", count: due.n },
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
      <main className="mx-auto w-full max-w-6xl px-4 py-6 md:px-8 md:py-9">{children}</main>
    </div>
  );
}
