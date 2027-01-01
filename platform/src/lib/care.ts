/** Looking after clients: the launch checklist, domains and renewals. Nothing here touches the network or database. */
import { daysBetween } from "./dates";

const FOR_CLIENT = /^client\s*:\s*/i;

/** One step per line. A line starting with "Client:" is theirs to do and shows on their page. */
export const DEFAULT_STEPS = [
  "Send the agreement and get it signed",
  "Send the first invoice",
  "Client: Send your logo, photos and anything you want on the site",
  "Client: Check that the phone number, hours and services are right",
  "Client: Tell us where your web address is registered, or that you need one",
  "Finish the site with their changes",
  "Test the buttons and the phone number on a real phone",
  "Client: Look over the finished site and tell us it's ready",
  "Put the site live",
  "Connect their web address",
  "Add the new site to their Google listing",
  "Show them how to ask for changes",
].join("\n");

export function parseSteps(text: string) {
  return text.split("\n").map((l) => l.trim()).filter((l) => l.replace(FOR_CLIENT, "")).slice(0, 40).map((l) => ({ text: l.replace(FOR_CLIENT, "").slice(0, 300), forClient: FOR_CLIENT.test(l) }));
}

/** "https://www.Example.com/about" becomes "example.com". Null if it isn't a web address. */
export function cleanDomain(value: string): string | null {
  const host = value.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/^www\./, "").replace(/\.$/, "");
  return host.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(host) ? host : null;
}

/** Set by proxy.ts, so the live page knows a visit came through the client's own domain. */
export const DOMAIN_HEADER = "x-client-domain";

/**
 * Which client domain a visit is for, or null when it's for this app itself.
 * Without a known address of our own every visit is treated as the app's.
 */
export function clientHost(host: string | null, own: (string | undefined)[]): string | null {
  const name = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  const ours = own.flatMap((u) => { try { return u ? [new URL(u.includes("://") ? u : `https://${u}`).hostname] : []; } catch { return []; } });
  if (!name || !ours.length || ours.includes(name) || name === "localhost" || name.endsWith(".internal") || /^[\d.]+$/.test(name) || name.startsWith("[")) return null;
  return cleanDomain(name);
}

export type Renewal = { kind: "plan" | "domain"; on: string };
/** Renewals that are late or due within `days`, soonest first. */
export function renewalsDue(b: { renewalDate: string | null; domainRenewsOn: string | null }, today: string, days: number): Renewal[] {
  return ([["plan", b.renewalDate], ["domain", b.domainRenewsOn]] as const)
    .flatMap(([kind, on]) => (on && daysBetween(today, on) <= days ? [{ kind, on }] : []))
    .sort((x, y) => x.on.localeCompare(y.on));
}
export const RENEWAL_LABEL = { plan: "Plan renews", domain: "Web address renews" } as const;
