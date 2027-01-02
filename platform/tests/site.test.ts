import { describe, expect, it } from "vitest";
import { keepKnownImages } from "@/lib/ai";
import { emptyItem, emptySection, safeHref, safeImage, siteDocSchema, STYLES, SECTION_TYPES, type SiteDoc } from "@/lib/site/doc";
import { contrast, inkOf, textOn } from "@/lib/site/color";
import { groupDays, readPage } from "@/lib/site/read-page";
import { renderSite } from "@/lib/site/render";
import { buildStarter } from "@/lib/site/starter";
import { sniffImage } from "@/lib/site/gather";

const HTML = `<html><head><title>Rosa's Plumbing</title><meta name="description" content="Family plumbers in Van Nuys since 1998.">
<style>a{color:#0a5cc2}b{color:#0a5cc2}i{color:#ccc}</style>
<script type="application/ld+json">{"@graph":[{"@type":"Plumber","telephone":"818-555-0100","address":{"streetAddress":"1 Main St","addressLocality":"Van Nuys","addressRegion":"CA","postalCode":"91401"},"openingHoursSpecification":[{"dayOfWeek":["Monday","Tuesday","Wednesday"],"opens":"08:00","closes":"17:30"}]}]}</script></head>
<body><img src="/logo.png" alt="logo"><h1>Rosa's Plumbing</h1><script>var x="hidden text"</script>
<h2>Drain cleaning</h2><p>We clear kitchen, bath and main line drains, usually the same day you call us.</p>
<h2>About our family</h2><p>Rosa started the company with one van, and her two sons now run the crews across the Valley every day.</p>
<img src="/van.jpg" alt="Our van" width="900"><img src="/tiny.gif" width="10">
<a href="tel:+18185550100">Call</a><a href="https://facebook.com/rosas">fb</a><p>© 2011 Rosa's. Lic #123456</p></body></html>`;

const page = readPage(HTML, "https://rosas.example/");
const business = { name: "Rosa's Plumbing", category: "Plumbing", phone: "+18185550100", email: null, address: null, city: "Van Nuys", region: "CA", postcode: null, socials: [] };
const starter = () => buildStarter({ business, pages: [page], extra: "", logo: "", photos: [] });

describe("reading a page", () => {
  it("pulls out what matters and skips scripts", () => {
    expect(page).toMatchObject({ title: "Rosa's Plumbing", hasViewport: false, hasPhoneLink: true, copyrightYear: 2011, address: "1 Main St, Van Nuys, CA 91401", colors: ["#0a5cc2"] });
    expect(page.hours).toEqual([{ days: "Monday to Wednesday", time: "8 am to 5:30 pm" }]);
    expect(page.text).not.toContain("hidden text");
    expect(page.images.map((i) => i.url)).toEqual(["https://rosas.example/van.jpg"]);
    expect(page.logo).toBe("https://rosas.example/logo.png");
    expect(page.socials).toEqual(["https://facebook.com/rosas"]);
  });
  it("survives very deep nesting", () => {
    expect(readPage("<div>".repeat(20_000) + "hi", "https://a.example/").text).toBe("hi");
  });
  it("keeps separate day ranges apart", () => {
    expect(groupDays(new Map([["Monday", "a"], ["Wednesday", "a"]]))).toHaveLength(2);
  });
});

describe("starter without AI", () => {
  it("is valid, uses their words, and lists what's missing", () => {
    const doc = siteDocSchema.parse(starter());
    expect(doc.sections.find((s) => s.type === "services")?.items[0].title).toBe("Drain cleaning");
    expect(doc.sections.find((s) => s.type === "about")?.body).toContain("one van");
    expect(doc.sections.some((s) => s.type === "reviews")).toBe(false);
    expect(doc.toConfirm.join()).toContain("Email address");
  });
});

describe("rendering", () => {
  const evil = `"><script>alert(1)</script>`;
  it("escapes everything and drops unsafe links and images", () => {
    const sections = SECTION_TYPES.map((t) => ({ ...emptySection(t, t), kicker: evil, heading: evil, body: evil, image: `https://x.example/${evil}`, buttonLabel: evil, buttonHref: "javascript:alert(1)", items: [{ title: evil, text: evil, meta: evil, image: evil }] }));
    for (const layout of ["default", "alt"] as const) {
      const doc: SiteDoc = { ...starter(), businessName: evil, metaTitle: evil, metaDescription: evil, logo: evil, socials: ["javascript:alert(1)", `https://x.example/${evil}`], contact: { phone: evil, email: evil, address: evil, license: evil, hours: [{ days: evil, time: evil }] }, sections: sections.map((s) => ({ ...s, layout })) };
      const html = renderSite(doc);
      expect(html).not.toContain("<script");
      expect(html).not.toContain("javascript:");
    }
  });
  it("hides hidden sections and the team's checklist", () => {
    const doc = starter();
    doc.toConfirm = ["SECRET"];
    doc.sections[1].hidden = true;
    const html = renderSite(doc);
    expect(html).not.toContain("SECRET");
    expect(html).not.toContain("Drain cleaning");
  });
  it("keeps text readable for any brand color", () => {
    for (const c of ["#ffff00", "#ff6600", "#000000", "#ffffff", "#7f7f7f", "#00aaff"]) {
      expect(contrast(c, textOn(c))).toBeGreaterThanOrEqual(4.2);
      expect(contrast(inkOf(c), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
    expect(STYLES).toHaveLength(7);
  });
});

describe("guards", () => {
  it("only allows safe addresses", () => {
    expect([safeHref("#contact"), safeHref("tel:1"), safeHref(" JavaScript:x"), safeHref("//evil")]).toEqual(["#contact", "tel:1", "", ""]);
    expect([safeImage("http://a/b.png"), safeImage("data:text/html;base64,AA"), safeImage("/files/../x")]).toEqual(["", "", ""]);
  });
  it("removes images the AI invented and repeated ids", () => {
    const doc = starter();
    doc.sections = [{ ...emptySection("hero", "a"), image: "https://made.up/x.jpg", items: [{ ...emptyItem(), image: "/files/ok" }] }, emptySection("about", "a")];
    const out = keepKnownImages(doc, new Set(["/files/ok"]));
    expect(out.sections[0].image).toBe("");
    expect(out.sections[0].items[0].image).toBe("/files/ok");
    expect(new Set(out.sections.map((s) => s.id)).size).toBe(2);
  });
  it("identifies images by content", () => {
    expect(sniffImage(Buffer.from("<html><body>not an image</body>"))).toBeNull();
    expect(sniffImage(Buffer.from('<?xml version="1.0"?><svg xmlns="x"></svg>'))).toBe("image/svg+xml");
  });
});
