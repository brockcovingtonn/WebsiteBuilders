import { dayOf } from "@/lib/dates";
import { dollars, totals, type ProposalItem } from "@/lib/proposal";

export type ProposalContent = { title: string; intro: string; items: ProposalItem[]; terms: string; validUntil: string };

/** What the client reads. The editor shows the same thing as its preview. */
export function ProposalView({ p, business, company, children }: { p: ProposalContent; business: string; company: string; children?: React.ReactNode }) {
  const { once, month } = totals(p.items);
  const groups = [["One time", "once", once], ["Every month", "month", month]] as const;
  return (
    <article>
      <p className="text-soft">From {company} for {business}</p>
      <h1 className="mt-2 text-3xl leading-tight text-balance break-words sm:text-4xl">{p.title}</h1>
      {p.intro && <p className="mt-4 max-w-prose text-lg break-words whitespace-pre-wrap">{p.intro}</p>}
      {groups.map(([label, every, total]) => {
        const items = p.items.filter((i) => i.every === every);
        if (!items.length) return null;
        return (
          <section key={every} className="mt-10">
            <h2 className="border-b-2 border-ink pb-2 text-lg">{label}</h2>
            <ul>
              {items.map((i, n) => (
                <li key={n} className="flex justify-between gap-6 border-b border-line py-4">
                  <div className="min-w-0">
                    <p className="font-medium break-words">{i.name || "Unnamed item"}</p>
                    {i.detail && <p className="mt-1 max-w-prose text-soft break-words whitespace-pre-wrap">{i.detail}</p>}
                  </div>
                  <p className="shrink-0 font-medium tabular-nums">{i.amount === null ? "No price yet" : i.amount === 0 ? "Included" : dollars(i.amount)}</p>
                </li>
              ))}
            </ul>
            <p className="flex items-baseline justify-between gap-6 pt-4"><span className="font-semibold">{every === "once" ? "Total to get started" : "Total each month"}</span><span className="text-2xl font-semibold tabular-nums">{dollars(total)}</span></p>
          </section>
        );
      })}
      {p.terms && (
        <section className="mt-10">
          <h2 className="text-lg">Good to know</h2>
          <p className="mt-2 max-w-prose break-words whitespace-pre-wrap">{p.terms}</p>
        </section>
      )}
      <p className="mt-8 text-soft">These prices hold until {dayOf(p.validUntil)}.</p>
      {children}
    </article>
  );
}
