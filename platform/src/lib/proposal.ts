import { z } from "zod";

const amount = z.number().int().min(0).max(10_000_000).nullable();
export const proposalItemSchema = z.object({
  name: z.string().trim().max(200),
  detail: z.string().trim().max(1500),
  /** Whole dollars. Null until someone sets a price. */
  amount,
  every: z.enum(["once", "month"]),
});
export type ProposalItem = z.infer<typeof proposalItemSchema>;

export const proposalEditSchema = z.object({
  title: z.string().trim().min(1, "Give the proposal a title").max(200),
  intro: z.string().trim().max(5000),
  items: z.array(proposalItemSchema).max(30),
  terms: z.string().trim().max(8000),
  validUntil: z.string().regex(/^20\d\d-\d\d-\d\d$/, "Choose the last day it can be accepted"),
});
export type ProposalEdit = z.infer<typeof proposalEditSchema>;

/** A reusable starting point for proposals, kept in Settings. */
export const packageSchema = z.object({ name: z.string().trim().min(1, "Give every package a name").max(100), includes: z.string().trim().max(1500), setup: amount, monthly: amount });
export type Package = z.infer<typeof packageSchema>;

export const totals = (items: ProposalItem[]) => {
  const sum = (every: ProposalItem["every"]) => items.reduce((n, i) => n + (i.every === every ? (i.amount ?? 0) : 0), 0);
  return { once: sum("once"), month: sum("month") };
};

export const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;
export function priceLine({ once, month }: { once: number; month: number }) {
  return [once && `${dollars(once)} one time`, month && `${dollars(month)} a month`].filter(Boolean).join(" + ") || "No charge";
}

/** What still has to be filled in before a client sees it, or null. */
export function notReady(p: { items: ProposalItem[]; validUntil: string }, today: string): string | null {
  if (!p.items.length) return "Add at least one item.";
  if (p.items.some((i) => !i.name)) return "Give every item a name.";
  if (p.items.some((i) => i.amount === null)) return "Set a price for every item. Use 0 for anything free.";
  if (p.validUntil < today) return "The last day to accept has passed. Choose a later one.";
  return null;
}

export function startingItems(pack: Package | null): ProposalItem[] {
  return [
    { name: pack ? `${pack.name} website, design and setup` : "Website design and setup", detail: pack?.includes ?? "", amount: pack?.setup ?? null, every: "once" },
    { name: pack ? `${pack.name} plan, hosting and updates` : "Hosting and updates", detail: "", amount: pack?.monthly ?? null, every: "month" },
  ];
}
