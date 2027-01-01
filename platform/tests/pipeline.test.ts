import { describe, expect, it } from "vitest";
import { addDays, dueLabel } from "@/lib/dates";
import { nextStep, type Signals } from "@/lib/pipeline";
import { notReady, priceLine, startingItems, totals } from "@/lib/proposal";
import { contrast } from "@/lib/site/color";
import { siteDocSchema } from "@/lib/site/doc";
import { siteCss } from "@/lib/site/render";
import { buildStarter } from "@/lib/site/starter";
import { TRADES, tradeFor } from "@/lib/site/trades";

const today = "2027-03-01";
const s = (over: Partial<Signals>): Signals => ({ stage: "good_fit", followUpOn: null, followUpNote: null, hasSite: false, hasLink: false, sampleSeen: null, proposal: null, lastTouch: today, ...over });
const sent = { status: "sent" as const, seen: false, sentOn: "2027-02-25", validUntil: "2027-03-20" };

describe("next step", () => {
  it("puts someone's own reminder first", () => {
    expect(nextStep(s({ followUpOn: "2027-02-27", followUpNote: "Call Ana" }), today)).toEqual({ text: "Call Ana", now: true });
    expect(nextStep(s({ followUpOn: "2027-03-04" }), today)).toEqual({ text: "Follow up on Mar 4, 2027", now: false });
  });
  it("walks a good fit from sample to outreach", () => {
    expect([s({}), s({ hasSite: true }), s({ hasSite: true, hasLink: true })].map((x) => nextStep(x, today).text)).toEqual(["Make a sample site", "Create a private link to the sample", "Reach out and offer the sample"]);
  });
  it("knows when to wait and when to chase", () => {
    expect(nextStep(s({ stage: "contacted" }), today).now).toBe(false);
    expect(nextStep(s({ stage: "contacted", lastTouch: "2027-02-22" }), today).text).toContain("7 days");
    expect(nextStep(s({ stage: "contacted", sampleSeen: today }), today).text).toContain("opened the sample");
    expect(nextStep(s({ stage: "proposal", proposal: sent }), today).text).toContain("haven't opened");
    expect(nextStep(s({ stage: "proposal", proposal: { ...sent, validUntil: "2027-02-28" } }), today).text).toContain("ran out");
  });
  it("handles calendar days", () => {
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect([dueLabel("2027-03-01", today), dueLabel("2027-02-26", today), dueLabel("2027-03-02", today)]).toEqual(["Today", "3 days late", "Tomorrow"]);
  });
});

describe("proposals", () => {
  it("never goes out without prices", () => {
    const items = startingItems(null);
    expect(notReady({ items, validUntil: today }, today)).toContain("price");
    const priced = startingItems({ name: "Basic", includes: "", setup: 500, monthly: 0 });
    expect(notReady({ items: priced, validUntil: today }, today)).toBeNull();
    expect(notReady({ items: priced, validUntil: "2027-02-28" }, today)).toContain("last day");
    expect(priceLine(totals([...priced, { name: "x", detail: "", amount: 1200, every: "month" }]))).toBe("$500 one time + $1,200 a month");
  });
});

describe("trades", () => {
  it("recognizes common types", () => {
    const ids = (["Plumbing", "Lawn service", "Personal injury law", "Coffee shop", "Mexican restaurant", "Auto repair", "Hair salon", "Barber shop", "Dentist", "Marketing agency", "Outdoor gear store", "Food delivery service"] as const).map((c) => tradeFor(c).id);
    expect(ids).toEqual(["plumbing", "garden", "office", "cafe", "restaurant", "auto", "salon", "barber", "clinic", "general", "shop", "restaurant"]);
    expect(tradeFor(null, "Ray's Plumbing").id).toBe("plumbing");
  });
  it("makes a valid site for every trade and flags everything that is only typical", () => {
    for (const trade of TRADES) {
      const doc = siteDocSchema.parse(buildStarter({ business: { name: "Test Co", category: null, phone: null, email: null, address: null, city: "Reseda", region: "CA", postcode: null, socials: [] }, pages: [], extra: "", logo: "", photos: [], trade }));
      const asks = doc.toConfirm.join("\n");
      if (trade.services.length) expect(asks).toContain(trade.services[0][0]);
      if (trade.steps.length) expect(asks).toContain("How it works");
      if (trade.line) expect(asks).toContain(trade.line);
      expect(doc.sections.filter((x) => x.type === "faq" || x.type === "menu").every((x) => x.hidden)).toBe(true);
    }
  });
  it("keeps dark pages readable whatever the brand color", () => {
    for (const primary of ["#000000", "#10203a", "#7a0000", "#ffff00", "#ffffff"]) {
      const css = siteCss({ ...buildStarter({ business: { name: "x", category: null, phone: null, email: null, address: null, city: null, region: null, postcode: null, socials: [] }, pages: [], extra: "", logo: "", photos: [] }), theme: { style: "night", primary, accent: "#ff0000" } });
      const v = (k: string) => css.match(new RegExp(`--${k}:(#[0-9a-f]{6})`, "i"))![1];
      for (const k of ["ink", "soft", "pi"]) for (const bg of ["bg", "band"]) expect(contrast(v(k), v(bg))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(v("p"), v("bg"))).toBeGreaterThanOrEqual(3);
      expect(contrast(v("pt"), v("p"))).toBeGreaterThanOrEqual(4.2);
    }
  });
});
