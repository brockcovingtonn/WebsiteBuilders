import type { Business } from "./db/schema";
import type { SiteAudit } from "./scoring";

type Draft = { subject: string; body: string };

/** Used when AI isn't set up. Says only what the website check found. */
export function templateEmail(o: { business: Pick<Business, "name" | "contactName" | "category" | "city">; audit: SiteAudit | null; sender: string; company: string; hasSample: boolean }): Draft {
  const { business: b, audit } = o;
  const hello = b.contactName ? `Hi ${b.contactName.split(" ")[0]},` : "Hello,";
  const saw =
    audit?.state === "none" ? `I was looking for ${b.name} online and couldn't find a website.`
    : audit?.state === "social_only" ? `I found ${b.name} on social media but couldn't find a website of your own.`
    : audit?.state === "broken" ? `I tried to visit the ${b.name} website and it didn't load properly for me.`
    : audit?.findings.length ? `I was looking at the ${b.name} website and noticed something you may want to know: ${audit.findings[0].charAt(0).toLowerCase()}${audit.findings[0].slice(1)}.`
    : `I came across ${b.name}${b.city ? ` in ${b.city}` : ""}.`;
  const offer = o.hasSample
    ? "We're a small local web studio, and we put together a sample of what a new site could look like for you:\n\n[LINK]\n\nIt's free to look at."
    : "We're a small local web studio, and we'd be glad to put together a free sample of what a new site could look like for you.";
  return {
    subject: audit?.state === "ok" || audit?.state === "broken" ? `A question about the ${b.name} website` : `A website for ${b.name}`,
    body: `${hello}\n\n${saw}\n\n${offer} If you like it, we can talk about cost.\n\n${o.hasSample ? "What do you think?" : "Would you like to see one?"}\n\n${o.sender}\n${o.company}`,
  };
}

/** The lines US law (CAN-SPAM) requires on every commercial email, business recipients included. */
export function emailFooter(o: { company: string; postalAddress: string; optOutUrl: string }) {
  return `--\nThis is a commercial message from ${o.company}, ${o.postalAddress}\nDon't want to hear from us again? ${o.optOutUrl}`;
}
