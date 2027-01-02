import { z } from "zod";

/**
 * A sample website is stored as a structured document, never as raw HTML.
 * Text scraped from other sites and text written by the AI both end up here,
 * and the renderer escapes everything, so neither can inject code into a page.
 */
export const STYLES = ["craft", "table", "calm", "market", "ledger", "night", "porch"] as const;
export const SECTION_TYPES = ["hero", "about", "services", "steps", "gallery", "menu", "reviews", "faq", "cta", "contact"] as const;

export const STYLE_INFO: Record<(typeof STYLES)[number], { label: string; hint: string }> = {
  craft: { label: "Craft", hint: "Trades and auto: big condensed type, solid blocks" },
  table: { label: "Table", hint: "Food and drink: photo first, warm serif" },
  calm: { label: "Calm", hint: "Beauty and health: quiet, rounded, airy" },
  market: { label: "Market", hint: "Shops and studios: lively, large type" },
  ledger: { label: "Ledger", hint: "Offices: composed, editorial, precise" },
  night: { label: "Night", hint: "Garages, gyms and barbers: dark page, tall type" },
  porch: { label: "Porch", hint: "Gardens, cleaning and pets: friendly slab type" },
};

export const SECTION_INFO: Record<(typeof SECTION_TYPES)[number], { label: string; items?: string; alt: string }> = {
  hero: { label: "Opening", alt: "Full-width photo" },
  about: { label: "About", alt: "Photo on the left" },
  services: { label: "Services", items: "Service", alt: "Simple list" },
  steps: { label: "How it works", items: "Step", alt: "Stacked" },
  gallery: { label: "Photos", items: "Photo", alt: "Even grid" },
  menu: { label: "Menu or prices", items: "Item", alt: "One column" },
  reviews: { label: "Reviews", items: "Review", alt: "One large quote" },
  faq: { label: "Questions", items: "Question", alt: "Two columns" },
  cta: { label: "Call to action", alt: "Plain" },
  contact: { label: "Contact and hours", alt: "Details on the right" },
};

const item = z.object({
  title: z.string().max(300),
  text: z.string().max(1500),
  meta: z.string().max(200).describe("Price for a menu item, reviewer name for a review, otherwise empty"),
  image: z.string().max(2000),
});

const section = z.object({
  id: z.string().min(1).max(60),
  type: z.enum(SECTION_TYPES),
  layout: z.enum(["default", "alt"]),
  hidden: z.boolean(),
  kicker: z.string().max(120).describe("Short line above the heading; usually empty"),
  heading: z.string().max(300),
  body: z.string().max(5000).describe("Plain text; blank line separates paragraphs"),
  image: z.string().max(2000),
  buttonLabel: z.string().max(80),
  buttonHref: z.string().max(2000).describe("tel:, mailto:, https:// or #section-id"),
  items: z.array(item).max(60),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const siteDocSchema = z.object({
  businessName: z.string().min(1).max(200),
  logo: z.string().max(2000),
  metaTitle: z.string().max(200),
  metaDescription: z.string().max(400),
  theme: z.object({ style: z.enum(STYLES), primary: hex, accent: hex }),
  contact: z.object({
    phone: z.string().max(60),
    email: z.string().max(200),
    address: z.string().max(300),
    license: z.string().max(20).describe("State contractor license number, digits only. Copy it exactly or leave it empty."),
    hours: z.array(z.object({ days: z.string().max(60), time: z.string().max(60) })).max(14),
  }),
  socials: z.array(z.string().max(500)).max(12),
  sections: z.array(section).max(30),
  toConfirm: z.array(z.string().max(400)).max(30).describe("Facts the team must confirm with the owner. Never shown on the site."),
});

export type SiteDoc = z.infer<typeof siteDocSchema>;
export type Section = SiteDoc["sections"][number];
export type SectionType = Section["type"];
export type Item = Section["items"][number];

export function emptySection(type: SectionType, id: string = `${type}-${Math.random().toString(36).slice(2, 7)}`): Section {
  return { id, type, layout: "default", hidden: false, kicker: "", heading: "", body: "", image: "", buttonLabel: "", buttonHref: "", items: [] };
}

export const emptyItem = (): Item => ({ title: "", text: "", meta: "", image: "" });

/** Only links that are safe to click survive; anything else becomes an empty string. */
export function safeHref(href: string): string {
  const h = href.trim();
  if (/^#[\w-]*$/.test(h)) return h;
  if (/^(https?:\/\/|tel:|mailto:)/i.test(h)) return h;
  return "";
}

/** Images may be our own stored files or an https URL. */
export function safeImage(src: string): string {
  const s = src.trim();
  return /^\/files\/[0-9a-f-]{36}$/.test(s) || /^https:\/\//i.test(s) || /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,/.test(s) ? s : "";
}
