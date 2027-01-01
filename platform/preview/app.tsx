import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Finder } from "@/components/finder";
import { Builder } from "@/components/builder";
import { ClientPage } from "@/components/client-page";
import { ProposalAnswer } from "@/components/proposal-answer";
import { ProposalEditor } from "@/components/proposal-editor";
import { ProposalView } from "@/components/proposal-view";
import { dollars, startingItems, totals, type ProposalEdit } from "@/lib/proposal";
import type { SiteDoc } from "@/lib/site/doc";
import { renderSite } from "@/lib/site/render";
import type { ListState } from "@/lib/discovery/contractors";
import { hooks } from "./stubs";

/** Screens saved from the real platform, plus the parts that run for real here: the builder and proposals. */
type Site = { id: string; businessId: string; business: string; doc: SiteDoc };
type Data = { screens: Record<string, string>; after: Record<string, string>; sites: Site[]; lupe: string; marigold: string; bright: string; valley: string; marker: { once: number; month: number; paying: number }; today: string; validUntil: string };
declare const PREVIEW: Data;
const D = PREVIEW;
const COMPANY = "Your Studio";
const LIST: ListState = { status: "ready", counties: ["Los Angeles"], kept: 5, loadedAt: new Date().toISOString(), startedAt: null, error: null };
const site = (businessId: string) => D.sites.find((s) => s.businessId === businessId)!;

const STOPS: [path: string, title: string, text: string][] = [
  ["/", "Your day", "Who to call, what clients did and what to do next."],
  ["/pipeline", "Pipeline", "Everyone you're working on, by stage, each with a next step."],
  ["/find", "Find contractors", "Tap Find contractors to see sample results, then open one."],
  [`/businesses/${D.marigold}`, "One client", "Their details, notes, sample site, proposal and messages."],
  [`/builder/${site(D.marigold).id}`, "Site builder", "This works. Scroll down, change some words, or try another look."],
  [`/s/${site(D.marigold).id}`, "What the client sees", "Their sample on a private link, with your changes."],
  ["/proposal", "Write a proposal", "This works too. Put in two prices, then tap Finish."],
  ["/client-proposal", "The client says yes", "What they get on their phone. Type a name and accept."],
  ["/launch", "Launch checklist", "It starts by itself after a yes. Tick a step, then scroll down for the rest."],
  ["/clients", "Your clients", "Plans, change requests and renewal dates in one place."],
  ["/client-page", "Their private page", "What a client uses after launch. Try asking for a change."],
  ["/", "Back to your day", "An accepted proposal turns into a client and a reminder."],
];

function App() {
  const [path, setPath] = useState("/");
  const [stop, setStop] = useState(0);
  const [toast, setToast] = useState("");
  const [sent, setSent] = useState<ProposalEdit>(() => ({ title: "A new website for Lupe's Yard & Garden", intro: "Hi Lupe, here is what we would do for Lupe's Yard & Garden, and what it costs.", items: startingItems(null), terms: "", validUntil: D.validUntil }));
  const [finished, setFinished] = useState(false);
  const [answer, setAnswer] = useState<{ yes: boolean; name: string } | null>(null);
  const [asks, setAsks] = useState<React.ComponentProps<typeof ClientPage>["requests"]>([
    { id: "2", body: "We're closed the first Friday of next month for training. Can you put that on the site?", photos: [], status: "new", reply: null, sent: "Today" },
    { id: "1", body: "Please change Friday hours to 8 am to 1 pm.", photos: [], status: "done", reply: "Done. Friday now says 8 am to 1 pm.", sent: "Last week" },
  ]);
  const docs = useRef(new Map(D.sites.map((s) => [s.id, s.doc])));
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const say = (text: string) => { setToast(text); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(""), 3500); };
  const go = (to: string, at?: number) => {
    const clean = to.replace(/#.*$/, "") || "/";
    setPath(clean);
    setToast("");
    const match = at ?? STOPS.findIndex(([p], n) => p === clean && (n !== STOPS.length - 1 || answer?.yes));
    if (match >= 0) setStop(match);
    scrollTo(0, 0);
  };
  useEffect(() => { Object.assign(hooks, { go, say, today: D.today, sent: (p: ProposalEdit) => { setSent(p); setFinished(true); setAnswer(null); go("/client-proposal", STOPS.findIndex(([p]) => p === "/client-proposal")); } }); });

  const click = (e: React.MouseEvent) => {
    const el = e.target as HTMLElement;
    const a = el.closest("a");
    if (a) {
      const href = a.getAttribute("href") ?? "";
      if (href.startsWith("#") || (/^https?:/.test(href) && !href.includes("example"))) return;
      e.preventDefault();
      if (href.startsWith("/c/") && path === `/businesses/${D.bright}`) go("/client-page");
      else if (has(href)) go(href);
      else say("This part needs the live platform.");
      return;
    }
    const button = el.closest("button");
    if (!button || el.closest("[data-live]")) return;
    e.preventDefault();
    const label = button.textContent ?? "";
    if (label === "Write a proposal" && path === `/businesses/${D.lupe}`) return go("/proposal");
    if (label === "Done" || label === "In a week") {
      const row = button.closest("li");
      if (row) (row as HTMLElement).style.display = "none";
      return say(label === "Done" ? "Ticked off. This preview forgets it when you leave the screen." : "Moved to next week. This preview forgets it when you leave the screen.");
    }
    say("This button needs the live platform.");
  };

  const page = () => {
    const [, kind, id] = path.split("/");
    if (kind === "builder") {
      const s = D.sites.find((x) => x.id === id)!;
      return <div data-live><Builder key={id} site={{ id, name: s.business, doc: docs.current.get(id)!, revision: 1 }} business={{ id: s.businessId, name: s.business }} images={[]} aiReady={false} note="" onChange={(d) => docs.current.set(id, d)} /></div>;
    }
    if (kind === "live") return <iframe title="Live site" srcDoc={renderSite(docs.current.get(id)!)} sandbox="allow-same-origin" className="h-[calc(100dvh-5.5rem)] w-full bg-white" />;
    if (path === "/client-page") {
      const send = async (body: string, photos: string[]) => { setAsks((l) => [{ id: String(l.length + 1), body: body + (photos.length ? `\n(${photos.length} ${photos.length === 1 ? "photo" : "photos"} added)` : ""), photos: [], status: "new", reply: null, sent: "Just now" }, ...l]); return {}; };
      return <div data-live><ClientPage token="" business="Bright Smile Family Dental" company={COMPANY} live={{ href: `/live/${site(D.bright).id}`, label: "brightsmile.example" }} sample={null} steps={[]} requests={asks} plan={{ name: "Growth", monthly: 250, renews: null, domain: "brightsmile.example", domainRenews: null }} photos send={send} finish={async () => ({})} /></div>;
    }
    if (kind === "s") {
      const s = D.sites.find((x) => x.id === id)!;
      return (
        <div className="flex h-[calc(100dvh-5.5rem)] flex-col">
          <header className="flex items-center justify-between gap-4 bg-ink px-4 py-2 text-white"><p className="min-w-0 truncate text-sm">A sample website for {s.business}, made by {COMPANY}</p><button className="btn btn-quiet btn-sm shrink-0">Give feedback</button></header>
          <iframe title="Sample" srcDoc={renderSite(docs.current.get(id)!)} sandbox="allow-same-origin" className="min-h-0 w-full flex-1 bg-white" />
        </div>
      );
    }
    if (path === "/find") {
      return (
        <main className="mx-auto max-w-6xl px-4 py-6">
          <a href="/" className="text-sm text-soft">Today</a>
          <h1 className="mt-1">Find businesses</h1>
          <p className="mt-1 max-w-prose text-soft">The live platform searches a directory of local businesses and the state&apos;s list of licensed contractors. The results here are made up.</p>
          <div data-live><Finder defaultArea="Van Nuys, CA" start="licensed" list={LIST} /></div>
        </main>
      );
    }
    if (path === "/proposal") {
      return <main data-live className="mx-auto max-w-6xl px-4 py-6"><a href={`/businesses/${D.lupe}`} className="text-sm text-soft">Lupe&apos;s Yard &amp; Garden</a><h1 className="mt-1 mb-6">Proposal</h1><ProposalEditor id="p" revision={1} initial={sent} business="Lupe's Yard & Garden" company={COMPANY} /></main>;
    }
    if (path === "/client-proposal") {
      const reply = (yes: boolean) => async (_: unknown, f: FormData) => { setAnswer({ yes, name: String(f.get("name") ?? "") }); scrollTo(0, 0); return null; };
      if (!finished) return <main className="mx-auto max-w-2xl px-5 py-10"><h1>No proposal yet</h1><p className="mt-2 text-soft">Write one first, with two prices.</p><a className="btn mt-4" href="/proposal">Write the proposal</a></main>;
      return (
        <main data-live className="mx-auto max-w-2xl px-5 py-10">
          {answer?.yes && <div role="status" className="mb-10 rounded-lg bg-leaf p-5 text-white"><p className="text-xl font-semibold">You&apos;re all set, {answer.name.split(" ")[0]}</p><p className="mt-1">Accepted by {answer.name}. {COMPANY} will be in touch with the agreement and next steps.</p></div>}
          {answer && !answer.yes && <p role="status" className="note mb-10">You said no to this for now. If you change your mind, just get in touch with {COMPANY}.</p>}
          <ProposalView p={sent} business="Lupe's Yard & Garden" company={COMPANY}>{!answer && <ProposalAnswer business="Lupe's Yard & Garden" company={COMPANY} accept={reply(true)} decline={reply(false)} />}</ProposalView>
        </main>
      );
    }
    const shown = path !== "/launch" ? path : `/businesses/${answer?.yes ? D.lupe : D.valley}`;
    return <Screen key={shown + !!answer?.yes} html={screen(shown, answer?.yes ? totals(sent.items) : null)} />;
  };

  const [, title, text] = STOPS[stop];
  return (
    <>
      <div onClick={click} onSubmit={(e) => { if (!(e.target as HTMLElement).closest("[data-live]")) { e.preventDefault(); say("This form needs the live platform."); } }} className="pb-[5.5rem]">{page()}</div>
      {toast && <p role="status" className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-sm rounded-md bg-ink px-4 py-3 text-center text-sm text-white">{toast}</p>}
      <nav aria-label="Tour" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white">
        <div className="mx-auto flex h-[5.5rem] max-w-3xl items-center gap-3 px-3">
          <button className="btn btn-quiet min-h-11 px-3" disabled={!stop} onClick={() => go(STOPS[stop - 1][0], stop - 1)}>Back</button>
          <p className="min-w-0 flex-1 text-sm leading-snug"><span className="font-semibold">{title}</span> <span className="text-soft tabular-nums">{stop + 1} of {STOPS.length}</span><br /><span className="text-soft">{text}</span></p>
          <button className="btn min-h-11 px-4" disabled={stop === STOPS.length - 1} onClick={() => go(STOPS[stop + 1][0], stop + 1)}>Next</button>
        </div>
      </nav>
    </>
  );
}

const key = (path: string) => (D.screens[path] ? path : path.startsWith("/inquiries") ? "/inquiries" : path);
function has(href: string) {
  const [, kind, id] = href.split("/");
  return !!D.screens[key(href)] || ((kind === "builder" || kind === "s" || kind === "live") && D.sites.some((s) => s.id === id)) || href === "/proposal";
}
function screen(path: string, accepted: { once: number; month: number } | null) {
  if (!accepted || !D.after[path]) return D.screens[key(path)];
  // The saved "after" screens carry marker prices; put in the ones typed here.
  const m = D.marker;
  return D.after[path].replaceAll(dollars(m.paying + m.month), dollars(m.paying + accepted.month)).replaceAll(dollars(m.once), dollars(accepted.once)).replaceAll(dollars(m.month), dollars(accepted.month)).replaceAll(`"${m.once}"`, `"${accepted.once}"`).replaceAll(`"${m.month}"`, `"${accepted.month}"`);
}
const Screen = ({ html }: { html: string }) => <div dangerouslySetInnerHTML={{ __html: html }} />;

createRoot(document.getElementById("app")!).render(<App />);
