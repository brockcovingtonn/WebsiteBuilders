import "server-only";
import { eq } from "drizzle-orm";
import { newToken } from "./auth";
import { today } from "./data";
import { DEFAULT_STEPS, parseSteps } from "./care";
import { addDays } from "./dates";
import { getDb, schema } from "./db";
import type { ProposalStatus, RequestStatus, Stage } from "./db/schema";
import type { ProposalItem } from "./proposal";
import { scoreBusiness, type SiteAudit } from "./scoring";
import { emptyItem, type SiteDoc } from "./site/doc";
import { buildStarter } from "./site/starter";

const { activities, businesses, inquiries, launchSteps, proposals, requests, shares, sites, siteVersions } = schema;

export async function hasSample() {
  const db = await getDb();
  const [[b], [q]] = await Promise.all([db.select({ id: businesses.id }).from(businesses).where(eq(businesses.sample, true)).limit(1), db.select({ id: inquiries.id }).from(inquiries).where(eq(inquiries.sample, true)).limit(1)]);
  return !!(b || q);
}

export async function clearSample() {
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.delete(inquiries).where(eq(inquiries.sample, true));
    await tx.delete(businesses).where(eq(businesses.sample, true));
  });
}

type Event = [daysAgo: number, kind: (typeof activities.$inferInsert)["kind"], body: string];
type Example = {
  name: string;
  category: string;
  city: string;
  stage: Stage;
  n: number;
  contact?: [name: string, role: string];
  email?: boolean;
  website?: string;
  /** Made-up license number, longer than any real one. */
  license?: string;
  /** Left out for a business known only from the license list. */
  audit?: [state: SiteAudit["state"], need: number, note: string, findings?: string[]];
  follow?: [inDays: number, note: string];
  fees?: [setup: number, monthly: number];
  details?: string;
  site?: (d: SiteDoc) => void;
  viewed?: [times: number, daysAgo: number];
  proposal?: { status: ProposalStatus; items: ProposalItem[]; sent?: number; views?: number; by?: string };
  log?: Event[];
  /** Clients only. Steps are how many from the top of the checklist are done. */
  care?: { steps: number; plan: string; live?: boolean; domain?: string; renews?: [plan: number, domain: number]; asks?: [daysAgo: number, body: string, status: RequestStatus, reply?: string][] };
};

const NONE: NonNullable<Example["audit"]> = ["none", 60, "No website listed"];
const SOCIAL: NonNullable<Example["audit"]> = ["social_only", 55, "Only on social media"];
const offer = (setup: number, monthly: number): ProposalItem[] => [
  { name: "Website design and setup", detail: "A five-page site written and designed for you, set up on your own web address.", amount: setup, every: "once" },
  { name: "Hosting, updates and changes", detail: "We keep it online and secure, and make the small changes you send us.", amount: monthly, every: "month" },
];
const hours = (d: SiteDoc, list: [string, string][]) => { d.contact.hours = list.map(([days, time]) => ({ days, time })); };
const show = (d: SiteDoc, type: string, edit: (s: SiteDoc["sections"][number]) => void) => { const s = d.sections.find((x) => x.type === type); if (s) { s.hidden = false; edit(s); } };
const about = (d: SiteDoc, heading: string, body: string) => d.sections.splice(d.sections.length - 2, 0, { id: "about", type: "about", layout: "default", hidden: false, kicker: "", heading, body, image: "", buttonLabel: "", buttonHref: "", items: [] });

/** Every name, number and price here is made up. Phone numbers use 555-01xx and emails use example.com, which reach nobody. */
const EXAMPLES: Example[] = [
  {
    name: "Three Oaks Plumbing", category: "Plumbing", city: "Van Nuys", stage: "proposal", n: 1, license: "99000001", contact: ["Ray Delgado", "Owner"], email: true, audit: NONE,
    details: "Mostly older homes. Best time to call is before 8 am. Wants the phone number big.",
    site: (d) => { hours(d, [["Monday to Friday", "7 am to 5 pm"], ["Saturday", "8 am to noon"]]); about(d, "Ray and two vans", "Ray has been fixing pipes in the Valley since he was nineteen. Today he runs two vans with his cousin Luis.\n\nCall the number on this page and one of them picks up."); show(d, "faq", (s) => { s.items = [{ ...emptyItem(), title: "Do you come out the same day?", text: "If you call before noon, usually yes." }, { ...emptyItem(), title: "Do you charge to give a quote?", text: "No. We look at the job and give you a price before we start." }]; }); },
    viewed: [4, 1], proposal: { status: "sent", items: offer(600, 150), sent: 2, views: 3 },
    log: [[9, "outreach", "Called\n\nRay picked up. No site because the last person who built one disappeared. Happy to look at a sample."], [6, "feedback", "This looks great. Can the phone number be bigger? And we don't do sewer lines."], [5, "note", "Took out sewer lines and made the number bigger. He asked what it would cost."]],
  },
  {
    name: "Marigold Bakery", category: "Bakery", city: "Reseda", stage: "talking", n: 2, contact: ["Ana Flores", "Owner"], email: true, audit: SOCIAL, follow: [0, "Call Ana about photos of the cakes"],
    site: (d) => { hours(d, [["Tuesday to Saturday", "6 am to 3 pm"], ["Sunday", "7 am to 1 pm"]]); d.sections[0].heading = "Conchas, cakes and good coffee in Reseda"; d.sections[0].body = "Baked every morning. Come early for the conchas."; show(d, "menu", (s) => { s.heading = "From the oven"; s.items = [["Concha", "Vanilla, chocolate or strawberry", "$2.50"], ["Guava turnover", "", "$3.75"], ["Tres leches", "By the slice", "$6"], ["Café de olla", "Cinnamon and piloncillo", "$4"], ["Birthday cake", "Order three days ahead", "from $45"], ["Bolillo", "Half a dozen", "$4.50"]].map(([title, text, meta]) => ({ ...emptyItem(), title, text, meta })); }); },
    viewed: [6, 0], log: [[8, "outreach", "Visited\n\nBought conchas. Ana takes cake orders through Instagram messages and loses track of them."], [1, "feedback", "I love the colors! Could people order cakes from it?"]],
  },
  {
    name: "Northside Auto Care", category: "Auto repair", city: "North Hollywood", stage: "contacted", n: 3, contact: ["Dee Marsh", "Manager"], email: true, website: "http://northside-auto.example", audit: ["ok", 52, "Website has clear problems", ["Not set up for phones", "No secure connection, so browsers show a warning", "Footer still says 2014"]],
    site: (d) => hours(d, [["Monday to Friday", "8 am to 6 pm"], ["Saturday", "9 am to 2 pm"]]), viewed: [2, 1], log: [[3, "outreach", "Emailed: A question about the Northside Auto Care website"]],
  },
  {
    name: "Lupe's Yard & Garden", category: "Landscaping", city: "Sherman Oaks", stage: "good_fit", n: 4, license: "99000004", contact: ["Lupe Ortega", "Owner"], audit: NONE, site: () => {},
  },
  { name: "Corner Chair Barbers", category: "Barber shop", city: "Burbank", stage: "contacted", n: 5, audit: SOCIAL, site: (d) => hours(d, [["Tuesday to Saturday", "10 am to 7 pm"]]), log: [[7, "outreach", "Messaged on social media\n\nSent a link to the sample."]] },
  { name: "Bright Smile Family Dental", category: "Dentist", city: "Encino", stage: "client", n: 6, contact: ["Dr. Priya Nair", "Dentist"], email: true, website: "https://brightsmile.example", audit: ["ok", 30, "Website has some problems", ["Slow to respond (5.2 seconds)", "Phone number can't be tapped to call"]], fees: [900, 250], care: { steps: 99, plan: "Growth", live: true, domain: "brightsmile.example", renews: [341, 23], asks: [[0, "We're closed the first Friday of next month for training. Can you put that on the site?", "new"], [6, "Please change Friday hours to 8 am to 1 pm.", "done", "Done. Friday now says 8 am to 1 pm."]] }, site: (d) => hours(d, [["Monday to Thursday", "8 am to 5 pm"], ["Friday", "8 am to 1 pm"]]), proposal: { status: "accepted", items: offer(900, 250), sent: 24, views: 5, by: "Priya Nair" }, log: [[22, "feedback", "Priya Nair accepted the proposal: A new website for Bright Smile Family Dental."], [10, "site", "Put the site live"], [10, "note", "Old web address moved over without any trouble."], [6, "feedback", "Asked for a change: Please change Friday hours to 8 am to 1 pm."], [0, "feedback", "Asked for a change: We're closed the first Friday of next month for training. Can you put that on the site?"]] },
  { name: "Valley Spark Electric", category: "Electrician", city: "Tarzana", stage: "client", n: 7, license: "99000007", contact: ["Tom Reyes", "Owner"], email: true, audit: NONE, fees: [500, 150], site: () => {}, care: { steps: 4, plan: "Starter", asks: [[2, "My daughter took some good photos of the van. I'll send them this week.", "doing"]] }, log: [[12, "note", "Said yes on the phone. Came from a neighbor of Ray's."]] },
  { name: "Second Spring Vintage", category: "Vintage store", city: "Studio City", stage: "good_fit", n: 8, email: true, audit: SOCIAL },
  { name: "Hilltop Tax & Books", category: "Tax services", city: "Woodland Hills", stage: "found", n: 9, email: true, website: "http://hilltoptax.example", audit: ["ok", 47, "Website has clear problems", ["Not set up for phones", "Built with outdated page code", "No description for search results"]] },
  { name: "Iron Poppy Fitness", category: "Gym", city: "Canoga Park", stage: "found", n: 10, website: "http://ironpoppy.example", audit: ["broken", 58, "Website doesn't load"] },
  { name: "Wagging Well Grooming", category: "Pet groomer", city: "Northridge", stage: "found", n: 11, audit: NONE },
  { name: "Sol y Sal Cocina", category: "Mexican restaurant", city: "Van Nuys", stage: "found", n: 12, email: true, audit: SOCIAL },
  { name: "Ortiz & Daughters Plumbing", category: "Plumbing", city: "Van Nuys", stage: "found", n: 14, license: "99000014" },
  { name: "Cool Canyon Air", category: "Heating and air conditioning", city: "Reseda", stage: "found", n: 15, license: "99000015" },
  { name: "Clearview Window Cleaning", category: "Window cleaning", city: "Chatsworth", stage: "lost", n: 13, audit: NONE, log: [[14, "note", "Nephew is building one. Check back in the summer."]] },
];

export async function addSample(userId: string) {
  const db = await getDb();
  const now = Date.now();
  const back = (days: number, minutes = 0) => new Date(now - days * 86_400_000 - (minutes + 20) * 60_000);
  const day = today();
  await db.transaction(async (tx) => {
    for (const e of EXAMPLES) {
      const [state, need, note, findings = []] = e.audit ?? NONE;
      const audit: SiteAudit | null = e.audit ? { state, need, note, findings } : null;
      const facts = {
        phone: `+181855501${String(e.n).padStart(2, "0")}`,
        email: e.email ? `hello${e.n}@example.com` : null,
        address: e.audit ? `${e.n}00 Sample St` : null,
        licenseNo: e.license ?? null,
        confidence: 0.9,
        attribution: "Sample",
        audit,
      };
      const { score, reasons } = scoreBusiness(facts);
      const [b] = await tx
        .insert(businesses)
        .values({
          ...facts, origin: "manual", sample: true, name: e.name, category: e.category, website: e.website ?? null, city: e.city, region: "CA", stage: e.stage, score, scoreReasons: reasons, auditedAt: audit ? back(10) : null, websiteKnown: !!audit,
          contactName: e.contact?.[0], contactRole: e.contact?.[1], details: e.details, setupFee: e.fees?.[0], monthlyFee: e.fees?.[1], followUpOn: e.follow ? addDays(day, e.follow[0]) : null, followUpNote: e.follow?.[1], createdAt: back(45),
          ...(e.care && { plan: e.care.plan, clientToken: newToken(24), domain: e.care.domain, domainSeenAt: e.care.domain ? back(0) : null, renewalDate: e.care.renews ? addDays(day, e.care.renews[0]) : null, domainRenewsOn: e.care.renews ? addDays(day, e.care.renews[1]) : null }),
        })
        .returning();
      for (const [ago, kind, body] of e.log ?? []) await tx.insert(activities).values({ businessId: b.id, userId: kind === "feedback" ? null : userId, kind, body, createdAt: back(ago) });
      if (e.site) {
        const doc = buildStarter({ business: b, pages: [], extra: "", logo: "", photos: [] });
        e.site(doc);
        const [site] = await tx.insert(sites).values({ businessId: b.id, name: `${e.name} sample`, doc, updatedAt: back(e.care?.live ? 6 : 4), ...(e.care?.live && { liveDoc: doc, liveRevision: 1, liveAt: back(10) }) }).returning();
        await tx.insert(siteVersions).values({ siteId: site.id, label: "First draft", doc, createdAt: back(8) });
        await tx.insert(activities).values({ businessId: b.id, userId, kind: "site", body: "Created a sample site from their listing", createdAt: back(10) });
        if (e.stage !== "good_fit") await tx.insert(shares).values({ siteId: site.id, token: newToken(24), expiresAt: new Date(now + 30 * 86_400_000), views: e.viewed?.[0] ?? 0, lastViewedAt: e.viewed ? back(e.viewed[1]) : null, createdAt: back(8) });
      }
      if (e.care) {
        await tx.insert(launchSteps).values(parseSteps(DEFAULT_STEPS).map((s, position) => ({ businessId: b.id, position, ...s, doneAt: position < e.care!.steps ? back(10) : null })));
        for (const [ago, body, status, reply] of e.care.asks ?? []) await tx.insert(requests).values({ businessId: b.id, body, status, reply, closedAt: status === "done" ? back(ago - 1) : null, createdAt: back(ago) });
      }
      const p = e.proposal;
      if (p) {
        await tx.insert(proposals).values({
          businessId: b.id, token: newToken(24), status: p.status, title: `A new website for ${e.name}`, intro: `Hi ${e.contact?.[0].replace(/^Dr\. /, "").split(" ")[0]}, here is what we would do for ${e.name}, and what it costs.`, items: p.items,
          terms: "Your web address is yours to keep.\nYou can stop the monthly plan at any time with 30 days' notice.", validUntil: addDays(day, 28), sentAt: back(p.sent ?? 0), views: p.views ?? 0, lastViewedAt: p.views ? back(1) : null,
          answeredBy: p.by, answeredAt: p.by ? back(22) : null, createdAt: back(p.sent ?? 0),
        });
        if (p.status === "sent") await tx.insert(activities).values({ businessId: b.id, userId, kind: "proposal", body: `Proposal ready to send: A new website for ${e.name}`, createdAt: back(p.sent ?? 0) });
      }
    }
    await tx.insert(inquiries).values([
      { sample: true, name: "Carmen Ruiz", email: "carmen@example.com", phone: "818-555-0121", businessName: "Ruiz Family Tile", service: "New website", source: "website", message: "We do kitchen and bath tile and everything comes from word of mouth. My daughter says we need a website. How much does it cost and how long does it take?", createdAt: back(0, 50) },
      { sample: true, name: "Jon Park", email: "jon@example.com", businessName: "Parkside Music Lessons", service: "Website and booking", source: "website", message: "Can parents book and pay for lessons on the site? I have about 40 students.", createdAt: back(1) },
    ]);
  });
}
