/**
 * Makes one HTML page that shows the platform without a server: real screens
 * filled with the sample data, plus the site builder and proposals running live.
 *
 *   npm run build, then start the app on an empty database with SETUP_CODE=preview
 *   node preview/build.mjs http://localhost:4000 out.html
 */
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const [base, out] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, "..");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: "America/Los_Angeles" });
const page = await ctx.newPage();

await page.goto(base);
for (const [k, v] of [["code", "preview"], ["name", "You"], ["email", "you@example.com"], ["password", "preview password"]]) await page.fill(`[name=${k}]`, v);
await page.click("text=Create account");
await page.click("text=Try it with sample data");
await page.waitForSelector("text=made-up sample businesses");

// Made-up license records for the sample contractors, in the state's format.
const LICENSES = [["99000001", "THREE OAKS PLUMBING", "VAN NUYS", "91401", "01", "Sole Owner", "05/12/2009", "C36", "Exempt"], ["99000004", "LUPE'S YARD & GARDEN", "SHERMAN OAKS", "91403", "04", "Sole Owner", "02/03/2016", "C27", "Exempt"], ["99000007", "VALLEY SPARK ELECTRIC", "TARZANA", "91356", "07", "Corporation", "09/21/2012", "C10", "Workers' Compensation Insurance"], ["99000014", "ORTIZ & DAUGHTERS PLUMBING", "VAN NUYS", "91401", "14", "Sole Owner", "11/04/2003", "C36", "Exempt"], ["99000015", "COOL CANYON AIR", "RESEDA", "91335", "15", "Limited Liability", "06/18/2019", "C20| C10", "Workers' Compensation Insurance"]];
const file = ["LicenseNo,BusinessName,MailingAddress,City,County,ZIPCode,BusinessPhone,BusinessType,IssueDate,ExpirationDate,PrimaryStatus,Classifications(s),WorkersCompCoverageType", ...LICENSES.map(([no, name, city, zip, n, type, since, classes, comp]) => `${no},${name},PO BOX ${Number(n)},${city},Los Angeles,${zip},(818) 555 01${n},${type},${since},12/31/2030,CLEAR,${classes},${comp}`)].join("\n");
const loaded = await page.evaluate((body) => fetch("/api/contractors?counties=Los%20Angeles", { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body }).then((r) => r.status), file);
if (loaded !== 200) throw new Error(`Sample licenses didn't load: ${loaded}`);

const grab = async (url) => {
  await page.goto(base + url, { waitUntil: "networkidle" });
  return page.evaluate(() => {
    for (const s of document.querySelectorAll("select")) for (const o of s.options) o.toggleAttribute("selected", o.selected);
    const app = document.querySelector("main").parentElement.cloneNode(true);
    for (const n of app.querySelectorAll(".note")) if (n.textContent.includes("made-up sample businesses")) n.textContent = "Everything here is made up.";
    for (const n of app.querySelectorAll("script,[name^='$ACTION']")) n.remove();
    return app.outerHTML;
  }).then((html) => html.replaceAll(base, "https://your-address.example"));
};
const screens = {};
const links = async (sel) => [...new Set(await page.locator(sel).evaluateAll((l) => l.map((a) => a.getAttribute("href"))))];
for (const u of ["/", "/pipeline", "/inquiries", "/find", "/settings", "/clients", "/businesses"]) screens[u] = await grab(u);
const records = (await links("ul.panel a")).filter((h) => h.startsWith("/businesses/"));
for (const s of ["found", "good_fit", "contacted", "talking", "proposal", "client"]) screens[`/businesses?stage=${s}`] = await grab(`/businesses?stage=${s}`);
screens["/businesses?search=licensed"] = await grab("/businesses?license=yes");
const sites = [], ids = {};
for (const u of records) {
  screens[u] = await grab(u);
  const name = await page.textContent("h1");
  ids[name] = u.split("/")[2];
  for (const b of await links('a[href^="/builder/"]')) {
    const id = b.split("/")[2];
    const api = (q) => page.evaluate((x) => fetch(x).then((r) => r.json()), `/api/sites/${id}/versions${q}`);
    const { doc } = await api(`?version=${(await api("")).versions[0].id}`);
    sites.push({ id, businessId: u.split("/")[2], business: name, doc });
  }
}
const lupe = ids["Lupe's Yard & Garden"], marigold = ids["Marigold Bakery"], bright = ids["Bright Smile Family Dental"], valley = ids["Valley Spark Electric"];

// Take one proposal all the way to yes, with prices that are easy to swap later.
const marker = { once: 54321, month: 7654, paying: 400 };
await page.goto(`${base}/businesses/${lupe}`);
await page.click("text=Write a proposal");
await page.waitForURL(/proposals/);
await page.getByLabel("Price ($)").nth(0).fill(String(marker.once));
await page.getByLabel("Price ($)").nth(1).fill(String(marker.month));
const validUntil = await page.inputValue("[type=date]");
await page.click("text=Finish and get the link");
const client = await (await browser.newContext()).newPage();
await client.goto(await page.inputValue("[aria-label=Link]"));
await client.fill("[name=name]", "Lupe Ortega");
await client.check("[name=agree]");
await client.click("text=Accept this proposal");
await client.waitForSelector("text=all set");
const after = {};
for (const u of ["/", "/pipeline", "/clients", `/businesses/${lupe}`]) after[u] = await grab(u);
if (!after["/pipeline"].includes(`$${(marker.paying + marker.month).toLocaleString("en-US")} a month`)) throw new Error("Sample prices changed: update marker.paying");
const css = (await page.evaluate(async () => (await Promise.all([...document.querySelectorAll("link[rel=stylesheet]")].map((l) => fetch(l.href).then((r) => r.text())))).join("\n"))).replace(/@font-face\s*{[^}]*}/g, "").replaceAll("Instrument Sans Variable", "Instrument Sans");
await browser.close();

const stub = path.join(root, "preview/stubs.tsx");
const js = await build({
  entryPoints: [path.join(root, "preview/app.tsx")], bundle: true, write: false, format: "iife", target: "safari16", minify: true, jsx: "automatic", tsconfig: path.join(root, "tsconfig.json"), define: { "process.env.NODE_ENV": '"production"' },
  plugins: [{ name: "stubs", setup(b) { b.onResolve({ filter: /^(next\/(link|navigation)|@\/lib\/client|@\/app\/\(app\)\/(proposal-)?actions)$/ }, () => ({ path: stub })); } }],
});
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const safe = (s) => s.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const data = JSON.stringify({ screens, after, sites, lupe, marigold, bright, valley, marker, today, validUntil }).replace(/</g, "\\u003c");
fs.writeFileSync(out, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Client platform preview</title>
<meta name="claude:search" content="A tap-through preview of a client management platform for a small web design studio. Walk through a daily to-do screen, a sales pipeline, client records, a working website builder and a proposal a client can accept. All businesses shown are made up.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400..700&display=swap">
<style>${css}
:root{color-scheme:light}body{margin:0}@media(max-width:1023px){input,select,textarea{font-size:16px!important}}</style></head>
<body><div id="app"></div><script>const PREVIEW=${data};</script><script>${safe(js.outputFiles[0].text)}</script></body></html>`);
console.log(`${out}: ${(fs.statSync(out).size / 1e6).toFixed(1)} MB, ${Object.keys(screens).length} screens, ${sites.length} sites`);
