"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShareForm, useSeconds } from "@/components/business-tools";
import { post } from "@/lib/client";
import { emptyItem, emptySection, SECTION_INFO, SECTION_TYPES, STYLE_INFO, STYLES, type Section, type SectionType, type SiteDoc } from "@/lib/site/doc";
import { fontsUrl, renderSite, siteBody, siteCss } from "@/lib/site/render";

type Image = { src: string; name: string };
type Props = { site: { id: string; name: string; doc: SiteDoc; revision: number }; business: { id: string; name: string }; images: Image[]; aiReady: boolean; note: string; live?: boolean; onChange?: (d: SiteDoc) => void };
type Panel = "section" | "site" | "history" | "share";

export function Builder({ site, business, images: startImages, aiReady, note, live, onChange }: Props) {
  const [doc, setDoc] = useState(site.doc);
  const [selected, setSelected] = useState<string | null>(site.doc.sections[0]?.id ?? null);
  const [panel, setPanel] = useState<Panel>("section");
  const [phone, setPhone] = useState(false);
  const [images, setImages] = useState(startImages);
  const [status, setStatus] = useState<"saved" | "saving" | "unsaved" | "error">("saved");
  const [problem, setProblem] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [thread, setThread] = useState<{ who: "you" | "ai" | "error"; text: string }[]>(note ? [{ who: "error", text: note }] : []);

  const revision = useRef(site.revision);
  const latest = useRef(doc);
  const saved = useRef(doc);
  const saving = useRef<Promise<boolean> | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [firstHtml] = useState(() => renderSite(site.doc, { editing: true }));

  /** Writes the newest version to the server; waits for a save already under way. */
  const save = useCallback(async (version?: string): Promise<boolean> => {
    while (saving.current) await saving.current;
    const doc = latest.current;
    if (doc === saved.current && !version) return true;
    setStatus("saving");
    const run = (async () => {
      const res = await post<{ revision: number }>(`/api/sites/${site.id}/save`, { doc, revision: revision.current, version });
      if (!res.ok) {
        setStatus("error");
        setProblem(res.status === 422 ? "Something is too long or missing, such as an empty business name. Fix it and it will save." : res.error);
        return false;
      }
      revision.current = res.revision;
      saved.current = doc;
      setProblem("");
      setStatus(latest.current === doc ? "saved" : "unsaved");
      return true;
    })();
    saving.current = run;
    const ok = await run;
    saving.current = null;
    return ok;
  }, [site.id]);

  const change = useCallback((next: SiteDoc) => {
    latest.current = next;
    setDoc(next);
    setStatus("unsaved");
    onChange?.(next);
  }, [onChange]);

  useEffect(() => {
    if (doc === saved.current) return;
    const t = setTimeout(() => void save(), 900);
    return () => clearTimeout(t);
  }, [doc, save]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => latest.current !== saved.current && e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);

  const send = useCallback((msg: object) => frame.current?.contentWindow?.postMessage(msg, "*"), []);
  const draw = useCallback((d: SiteDoc, sel: string | null) => send({ css: siteCss(d), fonts: fontsUrl(d), body: siteBody(d), selected: sel }), [send]);
  const pick = useRef(selected);
  useEffect(() => { pick.current = selected; }, [selected]);
  // On a phone, a shrunken computer page is too small to read.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (innerWidth < 700) setPhone(true); }, []);
  useEffect(() => { draw(doc, pick.current); }, [doc, draw]);

  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      if (e.data?.ready) draw(latest.current, pick.current);
      if (typeof e.data?.select === "string") {
        setSelected(e.data.select);
        setPanel("section");
        send({ show: e.data.select });
      }
    };
    addEventListener("message", hear);
    return () => removeEventListener("message", hear);
  }, [draw, send]);

  const choose = (id: string) => { setSelected(id); setPanel("section"); send({ show: id }); };
  const section = doc.sections.find((s) => s.id === selected) ?? null;
  const setSection = (next: Section) => change({ ...doc, sections: doc.sections.map((s) => (s.id === next.id ? next : s)) });
  const move = (id: string, by: number) => {
    const list = [...doc.sections];
    const i = list.findIndex((s) => s.id === id);
    if (!list[i + by]) return;
    [list[i], list[i + by]] = [list[i + by], list[i]];
    change({ ...doc, sections: list });
  };
  const add = (type: SectionType) => {
    const s = { ...emptySection(type), heading: SECTION_INFO[type].label, items: SECTION_INFO[type].items ? [{ ...emptyItem(), title: `New ${SECTION_INFO[type].items!.toLowerCase()}` }] : [] };
    const at = doc.sections.findIndex((x) => x.id === selected);
    const list = [...doc.sections];
    list.splice(at < 0 ? list.length : at + 1, 0, s);
    change({ ...doc, sections: list });
    setSelected(s.id);
    setPanel("section");
    setTimeout(() => send({ show: s.id }), 60);
  };

  const upload = async (file: File) => {
    const res = await fetch(`/api/sites/${site.id}/images?name=${encodeURIComponent(file.name)}`, { method: "POST", headers: { "Content-Type": file.type || "image/unknown" }, body: file }).catch(() => null);
    const data = await res?.json().catch(() => null);
    if (!data?.ok) return data?.error ?? "The image couldn't be uploaded. Try again.";
    setImages((l) => [{ src: data.src, name: data.name }, ...l]);
    return data.src as string;
  };

  async function askAi(instruction: string, best: boolean) {
    setThread((t) => [...t, { who: "you", text: instruction }]);
    setAiBusy(true);
    if (await save()) {
      const res = await post<{ doc: SiteDoc; revision: number; summary: string }>(`/api/sites/${site.id}/edit`, { instruction, sectionId: panel === "section" ? selected : null, best });
      if (res.ok) {
        revision.current = res.revision;
        latest.current = saved.current = res.doc;
        setDoc(res.doc);
        setStatus("saved");
        if (!res.doc.sections.some((s) => s.id === selected)) setSelected(res.doc.sections[0]?.id ?? null);
        setThread((t) => [...t, { who: "ai", text: res.summary }]);
      } else setThread((t) => [...t, { who: "error", text: res.error }]);
    } else setThread((t) => [...t, { who: "error", text: "Your last changes couldn't be saved, so the AI didn't start." }]);
    setAiBusy(false);
  }

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line bg-white px-4 py-2.5">
        <Link href={`/businesses/${business.id}`} className="link text-sm" onClick={() => void save()}>Back</Link>
        <h1 className="min-w-0 flex-1 truncate text-base">{business.name}</h1>
        <span role="status" className={`text-sm ${status === "error" ? "text-rust" : "text-soft"}`}>{{ saved: "Saved", saving: "Saving…", unsaved: "Saving soon…", error: "Not saved" }[status]}</span>
        <div role="group" aria-label="Preview size" className="flex rounded-md border border-line text-sm">
          {[[false, "Computer"], [true, "Phone"]].map(([v, l]) => <button key={String(l)} aria-pressed={phone === v} onClick={() => setPhone(v as boolean)} className={`min-h-9 px-3 ${phone === v ? "bg-tint font-medium" : "text-soft"}`}>{l}</button>)}
        </div>
        <a className="btn btn-quiet" href={`/api/sites/${site.id}/export`}>Download</a>
        <button className="btn" onClick={() => setPanel("share")}>Share</button>
      </header>
      {live && <p className="note rounded-none">This site is live. Visitors keep seeing the live version until you update it on the <Link className="font-semibold underline" href={`/businesses/${business.id}`} onClick={() => void save()}>client&apos;s page</Link>.</p>}
      {problem && <p role="alert" className="error rounded-none">{problem} {status === "error" && <button className="font-semibold underline" onClick={() => void save()}>Try again</button>}</p>}

      <div className="grid min-h-0 flex-1 lg:grid-cols-[16rem_minmax(0,1fr)_21rem]">
        <aside inert={aiBusy} className="order-2 flex min-h-0 flex-col overflow-y-auto border-r border-line bg-white p-3 lg:order-1">
          <h2 className="px-1">Sections</h2>
          <ol className="mt-2 space-y-0.5">
            {doc.sections.map((s, i) => (
              <li key={s.id} className={`group flex items-center rounded-md ${s.id === selected && panel === "section" ? "bg-tint" : "hover:bg-tint"}`}>
                <button onClick={() => choose(s.id)} className="min-h-10 min-w-0 flex-1 truncate px-2 text-left text-sm"><span className={s.hidden ? "text-soft line-through" : "font-medium"}>{SECTION_INFO[s.type].label}</span></button>
                <button aria-label={`Move ${SECTION_INFO[s.type].label} up`} disabled={!i} onClick={() => move(s.id, -1)} className="size-8 text-soft hover:text-ink disabled:opacity-25">↑</button>
                <button aria-label={`Move ${SECTION_INFO[s.type].label} down`} disabled={i === doc.sections.length - 1} onClick={() => move(s.id, 1)} className="size-8 text-soft hover:text-ink disabled:opacity-25">↓</button>
              </li>
            ))}
          </ol>
          <select aria-label="Add a section" className="field mt-3 text-sm" value="" onChange={(e) => e.target.value && add(e.target.value as SectionType)}>
            <option value="">Add a section…</option>
            {SECTION_TYPES.map((t) => <option key={t} value={t}>{SECTION_INFO[t].label}</option>)}
          </select>
          <div className="mt-3 flex flex-col items-start border-t border-line pt-3">
            {([["site", "Look and contact details"], ["history", "Earlier versions"]] as const).map(([p, l]) => <button key={p} aria-pressed={panel === p} onClick={() => setPanel(p)} className={`min-h-10 w-full rounded-md px-2 text-left text-sm font-medium ${panel === p ? "bg-tint" : "hover:bg-tint"}`}>{l}</button>)}
          </div>
          {!!doc.toConfirm.length && (
            <div className="mt-4 rounded-md bg-sun-tint p-3 text-sm text-sun">
              <p className="font-semibold">Confirm with the owner</p>
              <ul className="mt-1.5 space-y-1.5">
                {doc.toConfirm.map((t, i) => (
                  <li key={t + i}><label className="flex gap-2"><input type="checkbox" className="mt-1 shrink-0 accent-sun" checked={false} onChange={() => change({ ...doc, toConfirm: doc.toConfirm.filter((_, n) => n !== i) })} /><span className="min-w-0 break-words">{t}</span></label></li>
                ))}
              </ul>
              <p className="mt-2 text-xs">Only your team sees this list.</p>
            </div>
          )}
        </aside>

        <div className="order-1 flex h-[70dvh] min-h-0 justify-center bg-[#dfe5e1] lg:order-2 lg:h-auto">
          <Scaled width={phone ? 390 : 1280}>
            <iframe ref={frame} title="Preview" srcDoc={firstHtml} sandbox="allow-scripts" className="size-full bg-white" />
          </Scaled>
        </div>

        <aside className="order-3 flex min-h-0 flex-col border-l border-line bg-white">
          <div inert={aiBusy} className="min-h-0 flex-1 overflow-y-auto p-4">
            {panel === "section" && (section ? <SectionEditor key={section.id} section={section} images={images} upload={upload} change={setSection} remove={() => { change({ ...doc, sections: doc.sections.filter((s) => s.id !== section.id) }); setSelected(null); }} /> : <p className="text-soft">Click a section in the preview to edit it.</p>)}
            {panel === "site" && <SiteEditor doc={doc} change={change} images={images} upload={upload} />}
            {panel === "history" && <History siteId={site.id} keep={(label) => save(label)} restore={(d) => { change(d); setSelected(d.sections[0]?.id ?? null); }} />}
            {panel === "share" && <div><h2 className="mb-3">Share with the client</h2><p className="mb-4 text-sm text-soft">They see the sample as it is now and as you keep editing it. They can leave feedback, which shows up on the business page.</p><ShareForm siteId={site.id} /></div>}
          </div>
          <AiBox ready={aiReady} busy={aiBusy} thread={thread} focus={panel === "section" && section ? SECTION_INFO[section.type].label : null} ask={askAi} />
        </aside>
      </div>
    </div>
  );
}

/** Shows its content at a real screen width, shrunk to fit the space there is. */
function Scaled({ width, children }: { width: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);
  const wide = Math.max(width, width > 1000 ? size.w : 0);
  const scale = size.w ? Math.min(1, size.w / wide) : 1;
  return (
    <div ref={box} className="relative w-full overflow-hidden">
      <div className="absolute top-0 left-1/2" style={{ width: wide, height: size.h / scale, transform: `translateX(${(-wide * scale) / 2}px) scale(${scale})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
}

function AiBox({ ready, busy, thread, focus, ask }: { ready: boolean; busy: boolean; thread: { who: "you" | "ai" | "error"; text: string }[]; focus: string | null; ask: (t: string, best: boolean) => void }) {
  const [text, setText] = useState("");
  const [best, setBest] = useState(false);
  const seconds = useSeconds(busy);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [thread, busy]);
  const go = () => { if (!text.trim() || busy) return; ask(text.trim(), best); setText(""); };
  return (
    <section aria-label="Ask AI" className="border-t border-line p-4">
      {(!!thread.length || busy) && (
        <div className="mb-3 max-h-44 space-y-2 overflow-y-auto text-sm" aria-live="polite">
          {thread.map((m, i) => <p key={i} className={m.who === "you" ? "text-soft" : m.who === "error" ? "error" : ""}>{m.who === "you" ? `You: ${m.text}` : m.text}</p>)}
          {busy && <p className="text-soft">Working on it… {seconds}s</p>}
          <div ref={end} />
        </div>
      )}
      {ready ? (
        <>
          <label className="label" htmlFor="ai">Ask AI to change {focus ? "something" : "the site"}</label>
          <textarea id="ai" rows={3} className="field" value={text} disabled={busy} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) go(); }} placeholder={focus ? `“Make this shorter” means the ${focus} section` : "Describe the change"} />
          <div className="mt-2 flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-leaf" checked={best} onChange={(e) => setBest(e.target.checked)} />Big change (stronger model, costs more)</label>
            <button className="btn" disabled={busy || !text.trim()} onClick={go}>Ask</button>
          </div>
        </>
      ) : <p className="note">AI is off. You can still edit everything by hand. Add an Anthropic API key on the server to turn it on.</p>}
    </section>
  );
}

function Text({ label, value, set, rows, hint }: { label: string; value: string; set: (v: string) => void; rows?: number; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {rows ? <textarea rows={rows} className="field text-sm" value={value} onChange={(e) => set(e.target.value)} /> : <input className="field text-sm" value={value} onChange={(e) => set(e.target.value)} />}
      {hint && <span className="mt-1 block text-xs text-soft">{hint}</span>}
    </label>
  );
}

function ImagePicker({ label, value, set, images, upload }: { label: string; value: string; set: (v: string) => void; images: Image[]; upload: (f: File) => Promise<string> }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {value ? <img src={value} alt="" className="h-14 w-20 rounded border border-line object-cover" /> : <span className="text-sm text-soft">None</span>}
        <button type="button" className="btn btn-text" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Close" : value ? "Change" : "Choose"}</button>
        {value && <button type="button" className="btn btn-danger" onClick={() => set("")}>Remove</button>}
      </div>
      {open && (
        <div className="mt-2 rounded-md border border-line p-2">
          <label className="btn btn-quiet btn-sm w-full cursor-pointer focus-within:outline-2">
            {busy ? "Uploading…" : "Upload an image"}
            <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setBusy(true);
              setError("");
              const r = await upload(f);
              setBusy(false);
              if (r.startsWith("/files/")) { set(r); setOpen(false); } else setError(r);
            }} />
          </label>
          {error && <p role="alert" className="error mt-2">{error}</p>}
          <div className="mt-2 grid max-h-52 grid-cols-3 gap-1.5 overflow-y-auto">
            {images.map((i) => (
              <button type="button" key={i.src} title={i.name} aria-label={`Use ${i.name}`} onClick={() => { set(i.src); setOpen(false); }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={i.src} alt="" loading="lazy" className="h-16 w-full rounded object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const SHOWS_IMAGE: SectionType[] = ["hero", "about"];
const SHOWS_BUTTON: SectionType[] = ["hero", "about", "services", "steps", "menu", "cta", "contact"];
const ITEM_FIELDS: Partial<Record<SectionType, { title?: string; text?: string; meta?: string; image?: boolean }>> = {
  services: { title: "Name", text: "Description", meta: "Price or detail", image: true },
  steps: { title: "Name", text: "Description" },
  gallery: { title: "Caption", image: true },
  menu: { title: "Name", text: "Description", meta: "Price" },
  reviews: { text: "What they said", meta: "Who said it" },
  faq: { title: "Question", text: "Answer" },
};

function SectionEditor({ section: s, images, upload, change, remove }: { section: Section; images: Image[]; upload: (f: File) => Promise<string>; change: (s: Section) => void; remove: () => void }) {
  const info = SECTION_INFO[s.type];
  const fields = ITEM_FIELDS[s.type];
  const set = (p: Partial<Section>) => change({ ...s, ...p });
  const setItem = (n: number, p: Partial<Section["items"][number]>) => set({ items: s.items.map((x, i) => (i === n ? { ...x, ...p } : x)) });
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h2>{info.label}</h2><div className="flex gap-2"><button className="btn btn-text" onClick={() => set({ hidden: !s.hidden })}>{s.hidden ? "Show" : "Hide"}</button><button className="btn btn-danger" onClick={remove}>Delete</button></div></div>
      {s.type === "reviews" && <p className="note">Only use reviews real customers wrote.</p>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-leaf" checked={s.layout === "alt"} onChange={(e) => set({ layout: e.target.checked ? "alt" : "default" })} />Other layout: {info.alt.toLowerCase()}</label>
      <Text label="Line above the heading" value={s.kicker} set={(kicker) => set({ kicker })} />
      <Text label="Heading" value={s.heading} rows={2} set={(heading) => set({ heading })} />
      <Text label="Text" value={s.body} rows={s.type === "about" ? 9 : 4} set={(body) => set({ body })} />
      {SHOWS_IMAGE.includes(s.type) && <ImagePicker label="Photo" value={s.image} set={(image) => set({ image })} images={images} upload={upload} />}
      {SHOWS_BUTTON.includes(s.type) && <div className="grid grid-cols-2 gap-3"><Text label="Button text" value={s.buttonLabel} set={(buttonLabel) => set({ buttonLabel })} /><Text label="Button link" value={s.buttonHref} set={(buttonHref) => set({ buttonHref })} hint="#contact, tel: or https:" /></div>}
      {s.type === "contact" && <p className="text-sm text-soft">Phone, address and hours are under “Look and contact details”.</p>}
      {fields && (
        <div className="space-y-3">
          {s.items.map((it, n) => (
            <fieldset key={n} className="space-y-3 rounded-md border border-line p-3">
              <legend className="px-1 text-sm font-medium">{info.items} {n + 1}</legend>
              {fields.title && <Text label={fields.title} value={it.title} set={(title) => setItem(n, { title })} />}
              {fields.text && <Text label={fields.text} value={it.text} rows={3} set={(text) => setItem(n, { text })} />}
              {fields.meta && <Text label={fields.meta} value={it.meta} set={(meta) => setItem(n, { meta })} />}
              {fields.image && <ImagePicker label="Photo" value={it.image} set={(image) => setItem(n, { image })} images={images} upload={upload} />}
              <div className="flex gap-3">
                <button className="btn btn-text" disabled={!n} onClick={() => { const l = [...s.items]; [l[n - 1], l[n]] = [l[n], l[n - 1]]; set({ items: l }); }}>Move up</button>
                <button className="btn btn-danger" onClick={() => set({ items: s.items.filter((_, i) => i !== n) })}>Remove</button>
              </div>
            </fieldset>
          ))}
          <button className="btn btn-quiet w-full" disabled={s.items.length >= 60} onClick={() => set({ items: [...s.items, emptyItem()] })}>Add {info.items?.toLowerCase()}</button>
        </div>
      )}
    </div>
  );
}

function SiteEditor({ doc, change, images, upload }: { doc: SiteDoc; change: (d: SiteDoc) => void; images: Image[]; upload: (f: File) => Promise<string> }) {
  const theme = (p: Partial<SiteDoc["theme"]>) => change({ ...doc, theme: { ...doc.theme, ...p } });
  const contact = (p: Partial<SiteDoc["contact"]>) => change({ ...doc, contact: { ...doc.contact, ...p } });
  const hours = doc.contact.hours;
  return (
    <div className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-base font-semibold">Look</legend>
        {STYLES.map((s) => (
          <label key={s} className={`flex cursor-pointer gap-3 rounded-md px-2 py-2 ${doc.theme.style === s ? "bg-tint" : "hover:bg-tint"}`}>
            <input type="radio" name="style" className="mt-1 accent-leaf" checked={doc.theme.style === s} onChange={() => theme({ style: s })} />
            <span className="text-sm"><span className="font-medium">{STYLE_INFO[s].label}</span><br /><span className="text-soft">{STYLE_INFO[s].hint}</span></span>
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        {(["primary", "accent"] as const).map((k) => <label key={k}><span className="label">{k === "primary" ? "Main color" : "Accent color"}</span><input type="color" className="h-10 w-full rounded-md border border-line bg-white p-1" value={doc.theme[k]} onChange={(e) => theme({ [k]: e.target.value })} /></label>)}
      </div>
      <Text label="Business name" value={doc.businessName} set={(businessName) => change({ ...doc, businessName })} />
      <ImagePicker label="Logo" value={doc.logo} set={(logo) => change({ ...doc, logo })} images={images} upload={upload} />
      <Text label="Phone" value={doc.contact.phone} set={(phone) => contact({ phone })} />
      <Text label="Email" value={doc.contact.email} set={(email) => contact({ email })} />
      <Text label="Address" value={doc.contact.address} set={(address) => contact({ address })} />
      <Text label="Contractor license number" value={doc.contact.license ?? ""} set={(license) => contact({ license: license.slice(0, 20) })} />
      <div>
        <span className="label">Hours</span>
        <div className="space-y-2">
          {hours.map((h, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label="Days" className="field text-sm" value={h.days} onChange={(e) => contact({ hours: hours.map((x, n) => (n === i ? { ...x, days: e.target.value } : x)) })} />
              <input aria-label="Time" className="field text-sm" value={h.time} onChange={(e) => contact({ hours: hours.map((x, n) => (n === i ? { ...x, time: e.target.value } : x)) })} />
              <button aria-label={`Remove ${h.days}`} className="btn btn-danger" onClick={() => contact({ hours: hours.filter((_, n) => n !== i) })}>Remove</button>
            </div>
          ))}
          <button className="btn btn-quiet btn-sm" disabled={hours.length >= 14} onClick={() => contact({ hours: [...hours, { days: "Monday to Friday", time: "9 am to 5 pm" }] })}>Add hours</button>
        </div>
      </div>
      <Text label="Title in search results" value={doc.metaTitle} set={(metaTitle) => change({ ...doc, metaTitle })} />
      <Text label="Description in search results" value={doc.metaDescription} rows={3} set={(metaDescription) => change({ ...doc, metaDescription })} />
    </div>
  );
}

function History({ siteId, keep, restore }: { siteId: string; keep: (label: string) => Promise<boolean>; restore: (d: SiteDoc) => void }) {
  const [list, setList] = useState<{ id: string; label: string; createdAt: string }[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const data = await fetch(`/api/sites/${siteId}/versions`).then((r) => r.json()).catch(() => null);
    if (data?.ok) setList(data.versions);
    else setError(data?.error ?? "Couldn't load earlier versions.");
  }, [siteId]);
  useEffect(() => { void load(); }, [load]);
  const stamp = () => new Date().toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div>
      <div className="flex items-center justify-between gap-2"><h2>Earlier versions</h2><button className="btn btn-quiet btn-sm" onClick={async () => { await keep(`Saved ${stamp()}`); await load(); }}>Keep this version</button></div>
      <p className="mt-1 text-sm text-soft">A version is kept each time the AI makes a change.</p>
      {error && <p role="alert" className="error mt-3">{error}</p>}
      {!list && !error && <p className="mt-3 text-soft">Loading…</p>}
      <ul className="mt-3 divide-y divide-line">
        {list?.map((v) => (
          <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 text-sm"><span className="line-clamp-2">{v.label}</span><span className="text-soft">{new Date(v.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span></span>
            <button className="btn btn-text" onClick={async () => {
              await keep(`Before going back, ${stamp()}`);
              const data = await fetch(`/api/sites/${siteId}/versions?version=${v.id}`).then((r) => r.json()).catch(() => null);
              if (data?.ok) { restore(data.doc); await load(); } else setError(data?.error ?? "Couldn't load that version.");
            }}>Go back to this</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
