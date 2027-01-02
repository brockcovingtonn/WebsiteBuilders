/** Stand-ins for everything that needs a server, used only by the preview page. */
import type { ProposalEdit } from "@/lib/proposal";
import { notReady } from "@/lib/proposal";

type Hooks = { go: (path: string) => void; say: (text: string) => void; draft: ProposalEdit | null; sent: (p: ProposalEdit) => void; today: string };
export const hooks: Hooks = { go: () => {}, say: () => {}, draft: null, sent: () => {}, today: "" };
const LATER = "This part needs the live platform.";

// next/link and next/navigation
export default function Link({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...rest}>{children}</a>;
}
export const useRouter = () => ({ push: hooks.go, refresh: () => {} });
export const usePathname = () => "/";

// server actions
export async function saveProposal(_: string, revision: number, p: ProposalEdit) {
  hooks.draft = p;
  return { ok: true as const, revision };
}
export async function sendProposal() {
  const error = notReady(hooks.draft!, hooks.today);
  if (error) return { ok: false as const, error };
  hooks.sent(hooks.draft!);
  return { ok: true as const, revision: 1 };
}
export async function deleteProposal() { hooks.say(LATER); }
export async function savePackages() { return { error: LATER }; }
export async function createShare() { return { error: `${LATER} There, this makes a private link to send.` }; }
export async function prepareEmail() { return { error: LATER }; }
export async function logOutreach() { hooks.say(LATER); }

// JSON endpoints
export async function sendPhoto() { return { ok: true as const, id: "photo" }; }
export async function post(url: string, body?: { classes?: string[] }) {
  if (url === "/api/search") return body?.classes ? { ok: true, searchId: "licensed", kept: 5, scanned: 5 } : { ok: false, status: 0, error: "Searching works once it's online. A test around Van Nuys found 1,000 businesses." };
  return url.endsWith("/save") ? { ok: true, revision: 1 } : { ok: false, status: 0, error: LATER };
}
