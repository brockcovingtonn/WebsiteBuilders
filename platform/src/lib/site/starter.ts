import type { Business } from "@/lib/db/schema";
import { cleanUrl } from "@/lib/discovery/directory";
import type { PageContent } from "./read-page";
import { emptyItem, emptySection, type Item, type Section, type SiteDoc } from "./doc";

export type StarterPhoto = { src: string; alt: string };
export type StarterInput = {
  business: Pick<Business, "name" | "category" | "phone" | "email" | "address" | "city" | "region" | "postcode" | "socials">;
  pages: PageContent[];
  extra: string;
  logo: string;
  photos: StarterPhoto[];
};

/** Look that usually suits a type of business. The team can change it in one click. */
export function lookFor(category: string | null): SiteDoc["theme"] {
  const c = (category ?? "").toLowerCase();
  const pick = (style: SiteDoc["theme"]["style"], primary: string, accent: string) => ({ style, primary, accent });
  if (/restaurant|caf|coffee|bakery|bar\b|pizz|food|eatery|diner|grill|taco|brew|wine|deli/.test(c)) return pick("table", "#8a2f1d", "#d99a2b");
  if (/salon|spa|beauty|nail|massage|barber|yoga|wellness|dent|clinic|medical|therap|doctor|health|chiro|skin|hair|vet/.test(c)) return pick("calm", "#2f6660", "#d7886b");
  if (/law|legal|attorney|account|tax|insur|financ|real estate|consult|notary|advis/.test(c)) return pick("ledger", "#1f3a5f", "#b08a3e");
  if (/store|shop|boutique|florist|flower|gift|gym|fitness|studio|dance|pet|event|toy|book/.test(c)) return pick("market", "#264b3b", "#f0b429");
  return pick("craft", "#c2410c", "#f2b705");
}

const callToAction = (category: string | null) => {
  const c = (category ?? "").toLowerCase();
  if (/restaurant|caf|coffee|bakery|bar\b|pizz|food|eatery|diner|grill/.test(c)) return "Get directions";
  if (/salon|spa|beauty|nail|massage|barber|dent|clinic|medical|therap|doctor|hair|vet|law|legal|attorney/.test(c)) return "Book an appointment";
  if (/store|shop|boutique/.test(c)) return "Visit the shop";
  return "Ask for a quote";
};

export function contactFrom({ business: b, pages }: StarterInput): SiteDoc["contact"] {
  const first = <T,>(pick: (p: PageContent) => T | null | undefined) => pages.map(pick).find((v) => (Array.isArray(v) ? v.length : v));
  const listed = [b.address, b.city, [b.region, b.postcode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return {
    phone: (b.phone ?? first((p) => p.phones[0]) ?? "").slice(0, 60),
    email: (first((p) => p.emails[0]) ?? b.email ?? "").slice(0, 200),
    address: ((b.address && listed) || first((p) => p.address) || listed).slice(0, 300),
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
 * Builds a starter without AI by rearranging the business's own words. It only
 * uses text that was found, and lists what's missing for the team to confirm.
 */
export function buildStarter(input: StarterInput): SiteDoc {
  const { business: b, pages, photos } = input;
  const contact = contactFrom(input);
  const type = b.category ?? b.name;
  const look = lookFor(type);
  const brandColor = pages[0]?.colors[0];
  const all = pages.flatMap(blocks);
  const toConfirm: string[] = [];
  const pictures = [...photos];
  const place = b.city ? ` in ${b.city}` : "";

  const contactHref = contact.phone ? `tel:${contact.phone.replace(/[^\d+]/g, "")}` : "#contact";
  const intro = pages[0]?.description || all.flatMap(prose)[0] || "";

  const hero: Section = {
    ...emptySection("hero", "top"),
    kicker: b.category ? `${b.category}${place}` : (b.city ?? ""),
    heading: b.name,
    body: intro.slice(0, 260),
    image: pictures.shift()?.src ?? "",
    buttonLabel: callToAction(type),
    buttonHref: "#contact",
  };

  const aboutBlock = all.find((x) => /about|our story|who we are|welcome|family/i.test(x.heading) && prose(x).length) ?? all.find((x) => prose(x).length && prose(x)[0] !== intro);
  const about: Section = {
    ...emptySection("about", "about"),
    heading: aboutBlock?.heading && aboutBlock.heading.length < 90 ? aboutBlock.heading : `About ${b.name}`,
    body: aboutBlock ? prose(aboutBlock).slice(0, 3).join("\n\n").slice(0, 1200) : "",
    image: pictures.shift()?.src ?? "",
  };
  if (!about.body) toConfirm.push("How long they've been in business and who runs it, for the About section");

  const used = new Set([aboutBlock?.heading, b.name]);
  const services: Item[] = [];
  for (const x of all) {
    const text = x.body.filter((l) => l.length > 25 && !NOISE.test(l))[0] ?? "";
    if (!x.heading || x.heading.length > 60 || used.has(x.heading) || NOISE.test(x.heading) || /contact|hours|location|testimonial|review|follow|welcome|about/i.test(x.heading) || !text) continue;
    used.add(x.heading);
    services.push({ ...emptyItem(), title: x.heading, text: text.slice(0, 240) });
    if (services.length === 6) break;
  }
  const serviceSection: Section = { ...emptySection("services", "services"), heading: "What we do", items: services, layout: services.length > 3 ? "alt" : "default" };
  if (!services.length) toConfirm.push("The services they offer; none could be read from what's online");

  const sections: Section[] = [hero];
  if (services.length) sections.push(serviceSection);
  if (about.body || about.image) sections.push(about);
  if (pictures.length >= 2) sections.push({ ...emptySection("gallery", "photos"), heading: "Photos", items: pictures.map((p) => ({ ...emptyItem(), image: p.src })) });
  sections.push({
    ...emptySection("cta", "get-in-touch"),
    heading: contact.phone ? "Call us today" : "Get in touch",
    body: "Tell us what you need and we'll take it from there.",
    buttonLabel: contact.phone ? "Call now" : "Contact us",
    buttonHref: contactHref,
  });
  sections.push({ ...emptySection("contact", "contact"), heading: "Contact" });

  if (!contact.hours.length) toConfirm.push("Opening hours");
  if (!contact.phone) toConfirm.push("Phone number");
  if (!contact.email) toConfirm.push("Email address for customers");
  if (!photos.length) toConfirm.push("Photos of their work, place or team");
  if (photos.length) toConfirm.push("Permission to keep using the photos copied from their current website");

  return {
    businessName: b.name,
    logo: input.logo,
    metaTitle: [b.name, b.category && `${b.category}${place}`].filter(Boolean).join(" | ").slice(0, 200),
    metaDescription: intro.slice(0, 160),
    theme: { ...look, primary: brandColor ?? look.primary },
    contact,
    socials: [...new Set([...b.socials, ...pages.flatMap((p) => p.socials)])].map(cleanUrl).filter((u): u is string => !!u).slice(0, 8),
    sections,
    toConfirm,
  };
}
