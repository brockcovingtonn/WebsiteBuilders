import type { Business } from "@/lib/db/schema";
import { cleanUrl } from "@/lib/discovery/directory";
import { CONTRACTOR } from "@/lib/discovery/licenses";
import type { PageContent } from "./read-page";
import { tradeFor, type Trade } from "./trades";
import { emptyItem, emptySection, type Item, type Section, type SiteDoc } from "./doc";

export type StarterPhoto = { src: string; alt: string };
export type StarterInput = {
  business: Pick<Business, "name" | "category" | "phone" | "email" | "address" | "city" | "region" | "postcode" | "socials"> & { licenseNo?: string | null };
  pages: PageContent[];
  extra: string;
  logo: string;
  photos: StarterPhoto[];
  trade?: Trade;
};

export function contactFrom({ business: b, pages }: StarterInput): SiteDoc["contact"] {
  const first = <T,>(pick: (p: PageContent) => T | null | undefined) => pages.map(pick).find((v) => (Array.isArray(v) ? v.length : v));
  const listed = [b.address, b.city, [b.region, b.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    phone: (b.phone ?? first((p) => p.phones[0]) ?? "").slice(0, 60),
    email: (first((p) => p.emails[0]) ?? b.email ?? "").slice(0, 200),
    address: ((b.address && listed) || first((p) => p.address) || listed).slice(0, 300),
    license: b.licenseNo ?? "",
    hours: (first((p) => p.hours) ?? []).slice(0, 14),
  };
}

type Block = { heading: string; body: string[] };

function blocks(p: PageContent): Block[] {
  const out: Block[] = [{ heading: "", body: [] }];
  for (const line of p.text.split("\n")) {
    if (line.startsWith("## ")) out.push({ heading: line.slice(3), body: [] });
    else out.at(-1)!.body.push(line);
  }
  return out;
}

const NOISE = /cookie|privacy|copyright|©|all rights reserved|subscribe|newsletter|log ?in|cart|skip to|menu$/i;
const prose = (b: Block) => b.body.filter((l) => l.length > 60 && !NOISE.test(l));

/**
 * Builds a starter without AI by rearranging the business's own words in the
 * order that suits their trade. Where nothing was found it falls back to what
 * is typical for the trade, and always lists that for the team to confirm.
 */
export function buildStarter(input: StarterInput): SiteDoc {
  const { business: b, pages, photos } = input;
  const contact = contactFrom(input);
  const kit = input.trade ?? tradeFor(b.category, b.name);
  const brandColor = pages[0]?.colors[0];
  const all = pages.flatMap(blocks);
  const toConfirm: string[] = [];
  const pictures = [...photos];
  const place = b.city ? ` in ${b.city}` : "";
  const contactHref = contact.phone ? `tel:${contact.phone.replace(/[^\d+]/g, "")}` : "#contact";
  const words = (w: [string, string]): Item => ({ ...emptyItem(), title: w[0], text: w[1] });

  const found = pages[0]?.description || all.flatMap(prose)[0] || "";
  const intro = found || kit.line;
  if (!found && kit.line) toConfirm.push(`The opening line, "${kit.line}" It's typical for this kind of business, not something they said`);

  const hero: Section = {
    ...emptySection("hero", "top"),
    layout: kit.cover ? "alt" : "default",
    kicker: kit.does ? b.name : b.category ? `${b.category}${place}` : (b.city ?? ""),
    heading: kit.does ? `${kit.does}${place}` : b.name,
    body: intro.slice(0, 260),
    image: pictures.shift()?.src ?? "",
    buttonLabel: kit.button,
    buttonHref: "#contact",
  };

  const aboutBlock = all.find((x) => /about|our story|who we are|welcome|family/i.test(x.heading) && prose(x).length) ?? all.find((x) => prose(x).length && prose(x)[0] !== found);
  const about: Section = {
    ...emptySection("about", "about"),
    heading: aboutBlock?.heading && aboutBlock.heading.length < 90 ? aboutBlock.heading : `About ${b.name}`,
    body: aboutBlock ? prose(aboutBlock).slice(0, 3).join("\n\n").slice(0, 1200) : "",
    image: pictures.shift()?.src ?? "",
  };
  if (!about.body) toConfirm.push("How long they've been in business and who runs it, for the About section");

  const used = new Set([aboutBlock?.heading, b.name]);
  let services: Item[] = [];
  for (const x of all) {
    const text = x.body.filter((l) => l.length > 25 && !NOISE.test(l))[0] ?? "";
    if (!x.heading || x.heading.length > 60 || used.has(x.heading) || NOISE.test(x.heading) || /contact|hours|location|testimonial|review|follow|welcome|about/i.test(x.heading) || !text) continue;
    used.add(x.heading);
    services.push({ ...emptyItem(), title: x.heading, text: text.slice(0, 240) });
    if (services.length === 6) break;
  }
  if (!services.length && kit.services.length) {
    services = kit.services.map(words);
    toConfirm.push(`Which of these they really offer: ${kit.services.map((w) => w[0]).join(", ")}. They're typical for the trade, so remove the rest before sharing`);
  } else if (!services.length) toConfirm.push("What they offer; none could be read from what's online");

  const made: Partial<Record<Section["type"], Section>> = {};
  if (services.length) made.services = { ...emptySection("services", "services"), heading: kit.servicesHeading, items: services, layout: kit.list || services.length > 4 ? "alt" : "default" };
  if (kit.steps.length) {
    made.steps = { ...emptySection("steps", "how-it-works"), heading: "How it works", items: kit.steps.map(words) };
    toConfirm.push("That \"How it works\" matches the way they work");
  }
  if (about.body || about.image) made.about = about;
  if (pictures.length >= 2) made.gallery = { ...emptySection("gallery", "photos"), heading: "Photos", items: pictures.map((p) => ({ ...emptyItem(), image: p.src })) };
  // Ready to fill in, and hidden until someone does.
  if (kit.order.includes("menu")) made.menu = { ...emptySection("menu", "menu"), hidden: true, heading: "Menu", items: [emptyItem(), emptyItem(), emptyItem()] };
  if (kit.questions.length) made.faq = { ...emptySection("faq", "questions"), hidden: true, heading: "Questions we get asked", items: kit.questions.map((q) => ({ ...emptyItem(), title: q })) };
  if (made.menu) toConfirm.push("Their menu and prices. A hidden Menu section is ready to fill in");
  if (made.faq) toConfirm.push("Answers for the hidden Questions section, then show it");

  const sections: Section[] = [
    hero,
    ...kit.order.flatMap((t) => made[t] ?? []),
    { ...emptySection("cta", "get-in-touch"), heading: kit.closing[0], body: kit.closing[1], buttonLabel: contact.phone ? "Call now" : "Contact us", buttonHref: contactHref },
    { ...emptySection("contact", "contact"), heading: "Contact" },
  ];

  if (!contact.hours.length) toConfirm.push("Opening hours");
  if (contact.license && !b.address) toConfirm.push("The business name. The state often lists owners last name first");
  if (contact.license) toConfirm.push(`That contractor license #${contact.license} is theirs. It's shown at the bottom of the page`);
  else if (b.region === "CA" && CONTRACTOR.test(b.category ?? "")) toConfirm.push("Their contractor license number. California requires licensed contractors to show it in advertising");
  if (!contact.phone) toConfirm.push("Phone number");
  if (!contact.email) toConfirm.push("Email address for customers");
  if (!photos.length) toConfirm.push("Photos of their work, place or team");
  if (photos.length) toConfirm.push("Permission to keep using the photos copied from their current website");

  return {
    businessName: b.name,
    logo: input.logo,
    metaTitle: [b.name, b.category && `${b.category}${place}`].filter(Boolean).join(" | ").slice(0, 200),
    metaDescription: intro.slice(0, 160),
    theme: { ...kit.theme, primary: brandColor ?? kit.theme.primary },
    contact,
    socials: [...new Set([...b.socials, ...pages.flatMap((p) => p.socials)])].map(cleanUrl).filter((u): u is string => !!u).slice(0, 8),
    sections,
    toConfirm,
  };
}
