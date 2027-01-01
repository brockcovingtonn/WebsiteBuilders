import { safeHref, safeImage, type Item, type Section, type SiteDoc } from "./doc";
import { contrast, glowOf, inkOf, mix, textOn } from "./color";
import { formatPhone, hostOf } from "@/lib/util";

const ENT: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ENT[c]);
const attr = esc;
const paras = (s: string) =>
  s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");

const FONTS: Record<SiteDoc["theme"]["style"], { head: string; body: string; query: string }> = {
  craft: { head: "'Barlow Condensed'", body: "'Barlow'", query: "family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500;600" },
  table: { head: "'Fraunces'", body: "'Karla'", query: "family=Fraunces:opsz,wght@9..144,400;9..144,600&family=Karla:wght@400;500;700" },
  calm: { head: "'Marcellus'", body: "'Figtree'", query: "family=Marcellus&family=Figtree:wght@400;500;600" },
  market: { head: "'Bricolage Grotesque'", body: "'Figtree'", query: "family=Bricolage+Grotesque:opsz,wght@12..96,600;12..96,800&family=Figtree:wght@400;500;600" },
  ledger: { head: "'Newsreader'", body: "'Public Sans'", query: "family=Newsreader:opsz,wght@6..72,400;6..72,500&family=Public+Sans:wght@400;500;600" },
  night: { head: "'Big Shoulders Display'", body: "'Archivo'", query: "family=Big+Shoulders+Display:wght@700;800&family=Archivo:wght@400;500;600" },
  porch: { head: "'Zilla Slab'", body: "'Nunito Sans'", query: "family=Zilla+Slab:wght@600;700&family=Nunito+Sans:opsz,wght@6..12,400;6..12,600;6..12,700" },
};

export const fontsUrl = (doc: SiteDoc) => `https://fonts.googleapis.com/css2?${FONTS[doc.theme.style].query}&display=swap`;

const BASE = `
*{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:400 1.0625rem/1.6 var(--body),system-ui,sans-serif}
img{display:block;max-width:100%}a{color:inherit}p{margin:0 0 1em}p:last-child{margin-bottom:0}
h1,h2,h3{font-family:var(--head),Georgia,serif;font-weight:var(--hw);line-height:1.08;margin:0;text-wrap:balance;overflow-wrap:break-word}
h1{font-size:clamp(2.5rem,6.4vw,var(--h1))}h2{font-size:clamp(1.85rem,3.8vw,var(--h2))}h3{font-size:1.3rem;line-height:1.25}
.w{width:min(1120px,100% - 2.5rem);margin-inline:auto}
section{padding-block:clamp(3.5rem,8vw,6.5rem);scroll-margin-top:4.5rem}
.k{margin:0 0 .8rem;color:var(--pi);font-weight:600}.lead{max-width:62ch}h2+.lead,h1+.lead{margin-top:1.2rem}
.lead,.muted{color:var(--soft)}
.top{position:sticky;top:0;z-index:5;background:var(--bg);border-bottom:1px solid var(--line)}
.top .w{display:flex;align-items:center;gap:1.5rem;min-height:4.25rem;padding-block:.5rem}
.brand{display:flex;align-items:center;gap:.75rem;margin-right:auto;font:var(--hw) 1.3rem/1.1 var(--head),Georgia,serif;text-decoration:none}
.brand img{max-height:2.75rem;max-width:11rem;width:auto}
.top nav{display:flex;gap:1.4rem}.top nav a{text-decoration:none;font-weight:500}.top nav a:hover{color:var(--pi)}
.b{display:inline-flex;align-items:center;justify-content:center;min-height:3rem;padding:.6rem 1.4rem;border-radius:var(--br);background:var(--p);color:var(--pt);font-weight:600;text-decoration:none;white-space:nowrap}
.b:hover{filter:brightness(.92)}.b.s{min-height:2.6rem;padding:.4rem 1.1rem}.b.o{background:none;color:inherit;box-shadow:inset 0 0 0 1.5px currentColor}
a:focus-visible,summary:focus-visible{outline:3px solid var(--a);outline-offset:3px}
.acts{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:2rem}
.pic{width:100%;object-fit:cover;border-radius:var(--r);background:var(--band)}
.two{display:grid;gap:clamp(2rem,5vw,4.5rem);align-items:center}
.hero{padding-block:clamp(3rem,7vw,6rem)}.hero .pic{aspect-ratio:5/4;max-height:36rem}
.cover{position:relative;display:grid;align-items:end;min-height:min(44rem,82vh);color:#fff;isolation:isolate}
.cover>.pic{position:absolute;inset:0;height:100%;max-height:none;border-radius:0;z-index:-2;aspect-ratio:auto}
.cover::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(to top,rgb(0 0 0/.82),rgb(0 0 0/.45) 55%,rgb(0 0 0/.25))}
.cover .k,.cover .lead{color:#fff}
.facts{border-top:3px solid currentColor;padding-top:1.25rem;display:grid;gap:1.1rem;align-self:end}.facts p{margin:0}.facts .hours td{border-color:color-mix(in srgb,currentColor 22%,transparent)}
.band{background:var(--band)}
.grid{display:grid;gap:clamp(1.5rem,3vw,2.5rem);margin-top:clamp(2rem,4vw,3.25rem);grid-template-columns:repeat(auto-fit,minmax(min(100%,16.5rem),1fr))}
.card h3{margin-bottom:.5rem}.card .pic{aspect-ratio:4/3;margin-bottom:1.1rem}
.rows{margin-top:clamp(1.75rem,3vw,2.5rem);border-top:1px solid var(--line)}
.rows>div{display:grid;gap:.35rem 2.5rem;padding-block:1.25rem;border-bottom:1px solid var(--line)}
.steps{counter-reset:s}.steps .card{counter-increment:s}.steps .card::before{content:counter(s);display:block;margin-bottom:.6rem;font:var(--hw) 2.5rem/1 var(--head),serif;color:var(--pi)}
.steps.stack{grid-template-columns:1fr;max-width:44rem}
.gal{columns:3 15rem;column-gap:1rem;margin-top:2.5rem}.gal figure{margin:0 0 1rem;break-inside:avoid}
.gal.even{columns:auto;display:grid;gap:1rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))}.gal.even figure{margin:0}.gal.even .pic{aspect-ratio:1}
figcaption{margin-top:.45rem;font-size:.95rem;color:var(--soft)}
.menu{display:grid;gap:0 4rem;margin-top:2.25rem}.menu>div{padding-block:.95rem;border-bottom:1px solid var(--line);break-inside:avoid}
.menu .t{display:flex;justify-content:space-between;gap:1rem;font-weight:600}.menu .t span:last-child{white-space:nowrap}
blockquote{margin:0}blockquote p{font-size:1.15rem}blockquote footer{margin-top:.9rem;font-weight:600}
.one blockquote p{font:var(--hw) clamp(1.5rem,3.2vw,2.25rem)/1.3 var(--head),serif;max-width:26ch;max-width:32em}
details{border-bottom:1px solid var(--line);padding-block:1.1rem}summary{cursor:pointer;font-weight:600;font-size:1.1rem}details p{margin-top:.7rem;max-width:62ch;color:var(--soft)}
.faq{margin-top:2.25rem;border-top:1px solid var(--line)}
.cta{background:var(--p);color:var(--pt)}.cta .lead,.cta .k{color:inherit}.cta .b{background:var(--pt);color:var(--p)}
.cta.plain{background:none;color:inherit;border-block:1px solid var(--line)}.cta.plain .lead{color:var(--soft)}.cta.plain .k{color:var(--pi)}.cta.plain .b{background:var(--p);color:var(--pt)}
dl{margin:0;display:grid;gap:1.5rem}dt{font-weight:600;margin-bottom:.2rem}dd{margin:0}dd a{text-underline-offset:.2em}
.big{font:var(--hw) clamp(1.6rem,3vw,2.2rem)/1.15 var(--head),serif;text-decoration:none}
.hours{width:100%;border-collapse:collapse}.hours td{padding:.7rem 0;border-bottom:1px solid var(--line)}.hours td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.foot{padding-block:2.5rem;border-top:1px solid var(--line);color:var(--soft)}.foot .w{display:flex;flex-wrap:wrap;gap:.75rem 2rem;justify-content:space-between}
@media(min-width:800px){.two{grid-template-columns:1fr 1fr}.two.flip>:first-child{order:2}.rows>div{grid-template-columns:minmax(12rem,1fr) 2fr}.menu.c2{grid-template-columns:1fr 1fr}.faq.c2{columns:2;column-gap:4rem}.faq.c2 details{break-inside:avoid}}
@media(max-width:799px){.top nav{display:none}.hero .two .pic{order:-1}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
`;

const STYLE_CSS: Record<SiteDoc["theme"]["style"], string> = {
  craft: `:root{--r:3px;--br:3px;--hw:700;--h1:5.5rem;--h2:3.25rem}h1,h2,.brand,.big{text-transform:uppercase;letter-spacing:.005em;line-height:.98}
.hero:not(.cover){background:var(--deep);color:#fff}.hero:not(.cover) .lead{color:rgb(255 255 255/.8)}.hero .k{color:var(--as)}.hero .b.o{color:#fff}.hero:not(.cover) .b:not(.o){background:var(--hb);color:var(--hbt)}
.services .card{border-top:5px solid var(--p);padding-top:1.1rem}h3{text-transform:none;font-size:1.6rem}`,
  table: `:root{--r:4px;--br:99px;--hw:400;--h1:5.25rem;--h2:3.25rem}h1,h2{letter-spacing:-.02em}h3{font-weight:600}.hero .two{align-items:end}.hero .pic{aspect-ratio:4/5}`,
  calm: `:root{--r:22px;--br:99px;--hw:400;--h1:4.5rem;--h2:2.9rem}.hero:not(.cover){background:var(--band)}section{padding-block:clamp(4rem,9vw,7.5rem)}.services .card{background:var(--band);border-radius:var(--r);padding:1.75rem}.services.band .card{background:var(--bg)}`,
  market: `:root{--r:12px;--br:10px;--hw:800;--h1:6rem;--h2:3.5rem}h1,h2{letter-spacing:-.035em;line-height:1}h3{font-weight:600}.hero:not(.cover){background:var(--p);color:var(--pt)}.hero:not(.cover) .lead,.hero:not(.cover) .k{color:inherit}.hero:not(.cover) .b:not(.o){background:var(--pt);color:var(--p)}`,
  ledger: `:root{--r:0;--br:0;--hw:400;--h1:4.75rem;--h2:2.75rem}h1,h2{letter-spacing:-.02em}h3{font-weight:500;font-size:1.45rem}.services .grid{gap:0;border-top:1px solid var(--ink)}.services .card{padding:1.5rem 1.5rem 1.5rem 0;border-bottom:1px solid var(--line)}`,
  night: `:root{--r:2px;--br:2px;--hw:800;--h1:7rem;--h2:4rem;color-scheme:dark}h1,h2,.brand,.big{text-transform:uppercase;line-height:.92}h3{font-size:1.75rem;line-height:1.05}.services .card{border-top:1px solid var(--pi);padding-top:1.1rem}.services .rows h3{color:var(--pi)}`,
  porch: `:root{--r:18px;--br:12px;--hw:700;--h1:4.9rem;--h2:3.1rem}h1,h2{letter-spacing:-.02em;line-height:1.02}h3{font-size:1.45rem}.hero:not(.cover){background:color-mix(in srgb,var(--a) 26%,#fff)}.services .grid{gap:1rem}.services .card{background:#fff;border:1.5px solid var(--line);border-radius:var(--r);padding:1.5rem}.steps .card::before{display:grid;place-items:center;width:3.25rem;height:3.25rem;border-radius:50%;background:var(--p);color:var(--pt);font-size:1.5rem}`,
};

export function siteCss(doc: SiteDoc) {
  const { style, primary, accent } = doc.theme;
  const f = FONTS[style];
  const dark = style === "night";
  const page = dark ? mix(primary, "#111214", 0.03) : style === "table" || style === "porch" ? mix(primary, "#ffffff", 0.03) : "#ffffff";
  // A dark brand colour would vanish on a dark page, so it is lightened there.
  const main = dark ? glowOf(primary, page, 3.2) : primary;
  const deep = mix(primary, "#0e1114", 0.14);
  const heroButton = contrast(primary, deep) >= 2.2 ? primary : glowOf(accent, deep, 3);
  const vars: Record<string, string> = {
    "--p": main,
    "--pt": textOn(main),
    "--pi": dark ? glowOf(primary, mix(primary, "#1c1e21", 0.06), 4.8) : inkOf(primary),
    "--a": accent,
    "--as": mix(accent, "#ffffff", 0.55),
    "--bg": page,
    "--band": dark ? mix(primary, "#1c1e21", 0.06) : mix(primary, "#ffffff", 0.07),
    "--deep": deep,
    "--hb": heroButton,
    "--hbt": textOn(heroButton),
    "--ink": dark ? "#f4f3ef" : mix(primary, "#14171a", 0.08),
    "--soft": dark ? "#b9bab8" : mix(primary, "#4b5157", 0.08),
    "--line": dark ? "#37393c" : mix(primary, "#d9dcdf", 0.1),
    "--head": f.head,
    "--body": f.body,
  };
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}${BASE}${STYLE_CSS[style]}`;
}
const pic = (src: string, alt: string, eager = false) => {
  const s = safeImage(src);
  return s ? `<img class="pic" src="${attr(s)}" alt="${attr(alt)}"${eager ? "" : ' loading="lazy"'}>` : "";
};

function button(label: string, href: string, cls = "") {
  const h = safeHref(href);
  if (!label || !h) return "";
  return `<a class="b ${cls}" href="${attr(h)}"${/^https?:/i.test(h) ? ' target="_blank" rel="noopener"' : ""}>${esc(label)}</a>`;
}

const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
const mapHref = (a: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`;

const hoursTable = (rows: SiteDoc["contact"]["hours"]) => (rows.length ? `<table class="hours"><tbody>${rows.map((h) => `<tr><td>${esc(h.days)}</td><td>${esc(h.time)}</td></tr>`).join("")}</tbody></table>` : "");

function facts({ contact: c }: SiteDoc) {
  if (!c.hours.length) return "";
  return `<div class="facts"><p class="big">${c.hours.length > 1 ? "When we're open" : "Hours"}</p>${hoursTable(c.hours.slice(0, 4))}${c.address ? `<p>${esc(c.address)}</p>` : ""}</div>`;
}

function head(s: Section, tag: "h1" | "h2" = "h2") {
  return `${s.kicker ? `<p class="k">${esc(s.kicker)}</p>` : ""}${s.heading ? `<${tag}>${esc(s.heading)}</${tag}>` : ""}${s.body ? `<div class="lead">${paras(s.body)}</div>` : ""}`;
}

const card = (i: Item) => `<div class="card">${pic(i.image, i.title)}<h3>${esc(i.title)}</h3>${i.text ? `<div class="muted">${paras(i.text)}</div>` : ""}${i.meta ? `<p>${esc(i.meta)}</p>` : ""}</div>`;

function renderSection(s: Section, doc: SiteDoc, band: boolean): string {
  const alt = s.layout === "alt";
  const act = button(s.buttonLabel, s.buttonHref);
  const open = (cls: string) => `<section id="${attr(s.id)}" data-section="${attr(s.id)}" class="${cls}${band ? " band" : ""}">`;

  switch (s.type) {
    case "hero": {
      const phone = doc.contact.phone;
      const call = phone && !s.buttonHref.startsWith("tel:") ? button(`Call ${formatPhone(phone)}`, telHref(phone), "o") : "";
      const text = `<div>${head(s, "h1")}${act || call ? `<div class="acts">${act}${call}</div>` : ""}</div>`;
      const image = pic(s.image, doc.businessName, true);
      if (alt && image) return `${open("hero cover")}${image}<div class="w">${text}</div></section>`;
      // With no photo yet, the space shows what visitors come for.
      const side = image || facts(doc);
      return `${open("hero")}<div class="w${side ? " two" : ""}">${text}${side}</div></section>`;
    }
    case "about": {
      const image = pic(s.image, s.heading);
      return `${open("about")}<div class="w${image ? ` two${alt ? " flip" : ""}` : ""}"><div>${head(s)}${act ? `<div class="acts">${act}</div>` : ""}</div>${image}</div></section>`;
    }
    case "services":
      return `${open("services")}<div class="w">${head(s)}${
        alt
          ? `<div class="rows">${s.items.map((i) => `<div><h3>${esc(i.title)}</h3><div class="muted">${paras(i.text)}${i.meta ? `<p>${esc(i.meta)}</p>` : ""}</div></div>`).join("")}</div>`
          : `<div class="grid">${s.items.map(card).join("")}</div>`
      }${act ? `<div class="acts">${act}</div>` : ""}</div></section>`;
    case "steps":
      return `${open("")}<div class="w">${head(s)}<div class="grid steps${alt ? " stack" : ""}">${s.items.map(card).join("")}</div>${act ? `<div class="acts">${act}</div>` : ""}</div></section>`;
    case "gallery":
      return `${open("")}<div class="w">${head(s)}<div class="gal${alt ? " even" : ""}">${s.items
        .map((i) => [pic(i.image, i.title), i.title] as const)
        .filter(([p]) => p)
        .map(([p, t]) => `<figure>${p}${t ? `<figcaption>${esc(t)}</figcaption>` : ""}</figure>`)
        .join("")}</div></div></section>`;
    case "menu":
      return `${open("")}<div class="w">${head(s)}<div class="menu${alt ? "" : " c2"}">${s.items
        .map((i) => `<div><div class="t"><span>${esc(i.title)}</span><span>${esc(i.meta)}</span></div>${i.text ? `<div class="muted">${paras(i.text)}</div>` : ""}</div>`)
        .join("")}</div>${act ? `<div class="acts">${act}</div>` : ""}</div></section>`;
    case "reviews": {
      const items = alt ? s.items.slice(0, 1) : s.items;
      return `${open("")}<div class="w">${head(s)}<div class="grid${alt ? " one" : ""}">${items
        .map((i) => `<blockquote>${paras(i.text)}<footer>${esc(i.meta || i.title)}</footer></blockquote>`)
        .join("")}</div></div></section>`;
    }
    case "faq":
      return `${open("")}<div class="w">${head(s)}<div class="faq${alt ? " c2" : ""}">${s.items
        .map((i) => `<details><summary>${esc(i.title)}</summary>${paras(i.text)}</details>`)
        .join("")}</div></div></section>`;
    case "cta":
      return `${open(`cta${alt ? " plain" : ""}`).replace(" band", "")}<div class="w">${head(s)}${act ? `<div class="acts">${act}</div>` : ""}</div></section>`;
    case "contact": {
      const c = doc.contact;
      const details = [
        c.phone && `<div><dt>Call</dt><dd><a class="big" href="${attr(telHref(c.phone))}">${esc(formatPhone(c.phone))}</a></dd></div>`,
        c.email && `<div><dt>Email</dt><dd><a href="mailto:${attr(c.email)}">${esc(c.email)}</a></dd></div>`,
        c.address && `<div><dt>Visit</dt><dd>${esc(c.address)}<br><a href="${attr(mapHref(c.address))}" target="_blank" rel="noopener">Get directions</a></dd></div>`,
      ].filter(Boolean).join("");
      const hours = hoursTable(c.hours);
      return `${open("")}<div class="w">${head(s)}<div class="two${alt ? " flip" : ""}" style="margin-top:2.5rem;align-items:start"><dl>${details}</dl><div>${hours}${act ? `<div class="acts">${act}</div>` : ""}</div></div></div></section>`;
    }
  }
}

const NAV_LABEL: Partial<Record<Section["type"], string>> = { about: "About", services: "Services", menu: "Menu", gallery: "Photos", reviews: "Reviews", faq: "Questions", contact: "Contact" };

export function siteBody(doc: SiteDoc) {
  const shown = doc.sections.filter((s) => !s.hidden);
  let plain = 0;
  const sections = shown.map((s) => renderSection(s, doc, s.type !== "hero" && s.type !== "cta" && plain++ % 2 === 1)).join("");
  const nav = shown.filter((s) => NAV_LABEL[s.type]).slice(0, 5);
  const logo = safeImage(doc.logo);
  const phone = doc.contact.phone;
  const socials = doc.socials.map(safeHref).filter((h) => h.startsWith("http"));
  return `<header class="top"><div class="w"><a class="brand" href="#">${logo ? `<img src="${attr(logo)}" alt="${attr(doc.businessName)}">` : esc(doc.businessName)}</a><nav>${nav
    .map((s) => `<a href="#${attr(s.id)}">${NAV_LABEL[s.type]}</a>`)
    .join("")}</nav>${phone ? button("Call", telHref(phone), "s") : ""}</div></header><main>${sections}</main><footer class="foot"><div class="w"><span>${esc(doc.businessName)}</span>${
    doc.contact.address ? `<span>${esc(doc.contact.address)}</span>` : ""
  }${doc.contact.license ? `<span>CA License #${esc(doc.contact.license)}</span>` : ""}${socials.map((h) => `<a href="${attr(h)}" target="_blank" rel="noopener">${esc(hostOf(h).split(".")[0].replace(/^./, (c) => c.toUpperCase()))}</a>`).join("")}</div></footer>`;
}

/** Runs only inside the builder's sandboxed preview frame. */
const EDIT_SCRIPT = `addEventListener("message",function(e){if(e.source!==parent)return;var d=e.data||{};
if(d.css!==undefined){document.getElementById("css").textContent=d.css;document.getElementById("fonts").href=d.fonts;document.body.innerHTML=d.body;mark(d.selected)}
if(d.show){var s=document.querySelector('[data-section="'+CSS.escape(d.show)+'"]');if(s)s.scrollIntoView({behavior:"smooth"});mark(d.show)}});
function mark(id){document.querySelectorAll("[data-section]").forEach(function(s){s.style.outline=s.dataset.section===id?"3px solid #2f6df6":"";s.style.outlineOffset="-3px"})}
document.addEventListener("click",function(e){var a=e.target.closest("a");if(a)e.preventDefault();var s=e.target.closest("[data-section]");parent.postMessage({select:s?s.dataset.section:null},"*")});
parent.postMessage({ready:true},"*");`;

export function renderSite(doc: SiteDoc, opts: { editing?: boolean; index?: boolean; url?: string } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(doc.metaTitle || doc.businessName)}</title><meta name="description" content="${attr(doc.metaDescription)}">${
    opts.index ? "" : '<meta name="robots" content="noindex,nofollow">'
  }${
    opts.url ? `<link rel="canonical" href="${attr(opts.url)}"><meta property="og:url" content="${attr(opts.url)}">` : ""
  }<link id="fonts" rel="stylesheet" href="${attr(fontsUrl(doc))}"><style id="css">${siteCss(doc)}</style></head><body>${siteBody(doc)}${opts.editing ? `<script>${EDIT_SCRIPT}</script>` : ""}</body></html>`;
}
