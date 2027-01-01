import { addDays, daysBetween, dayOf } from "./dates";
import type { ProposalStatus, Stage } from "./db/schema";

/** What we know about a business when deciding what to do next. Days are "2027-01-31". */
export type Signals = {
  stage: Stage;
  followUpOn: string | null;
  followUpNote: string | null;
  hasSite: boolean;
  hasLink: boolean;
  /** Last day the client opened a sample, if they have. */
  sampleSeen: string | null;
  proposal: { status: ProposalStatus; seen: boolean; sentOn: string | null; validUntil: string } | null;
  /** For clients: open change requests, the next launch step, and whether their site is live. */
  care?: { requests: number; step: string | null; live: boolean };
  /** Last day anything happened with them. */
  lastTouch: string;
};
export type NextStep = { text: string; now: boolean };

const QUIET_AFTER = 5;
const go = (text: string): NextStep => ({ text, now: true });
const wait = (text: string): NextStep => ({ text, now: false });

/**
 * One plain suggestion per business. A reminder someone set always wins over
 * anything worked out here, because they know something we don't.
 */
export function nextStep(s: Signals, today: string): NextStep {
  if (s.followUpOn && s.followUpOn <= today) return go(s.followUpNote || "Follow up with them");
  if (s.followUpOn) return wait(`${s.followUpNote || "Follow up"} on ${dayOf(s.followUpOn)}`);

  const quiet = daysBetween(s.lastTouch, today);
  const p = s.proposal;
  switch (s.stage) {
    case "good_fit":
      if (!s.hasSite) return go("Make a sample site");
      if (!s.hasLink) return go("Create a private link to the sample");
      return go("Reach out and offer the sample");
    case "contacted":
      if (s.sampleSeen) return go("They opened the sample. Give them a call");
      return quiet >= QUIET_AFTER ? go(`No answer for ${quiet} days. Try another way`) : wait(`Give them until ${dayOf(addDays(s.lastTouch, QUIET_AFTER))}`);
    case "talking":
      if (p?.status === "draft") return go("Finish and send the proposal");
      if (p?.status === "declined") return go("They turned the proposal down. Ask what would change that");
      return go("Write a proposal");
    case "proposal":
      if (!p || p.status === "withdrawn") return go("Write a proposal");
      if (p.status === "draft") return go("Finish and send the proposal");
      if (p.status === "declined") return go("They turned the proposal down. Ask what would change that");
      if (p.status === "accepted") return go("They accepted. Move them to Client");
      if (p.validUntil < today) return go("The proposal ran out. Ask if they still want it");
      if (p.seen) return quiet >= 2 ? go("They read the proposal. Ask if they have questions") : wait("They read the proposal. Give them a day or two");
      return daysBetween(p.sentOn ?? s.lastTouch, today) >= 3 ? go("They haven't opened the proposal. Check they got it") : wait("Waiting for them to open the proposal");
    case "client":
      if (s.care?.requests) return go(s.care.requests === 1 ? "Answer their change request" : `Answer ${s.care.requests} change requests`);
      if (s.care?.step) return go(`To launch: ${s.care.step}`);
      return wait(s.care?.live ? "Their site is live. Nothing is waiting" : "Put their site live");
    default:
      return wait("Nothing planned");
  }
}
