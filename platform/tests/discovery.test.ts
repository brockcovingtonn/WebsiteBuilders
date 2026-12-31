import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditWebsite } from "@/lib/audit";
import { resolveArea } from "@/lib/discovery/area";
import { cleanUrl, isSocial, milesBetween, remoteFile, toBusiness } from "@/lib/discovery/directory";
import { emailFooter, templateEmail } from "@/lib/outreach";
import { isPublicAddress, safeFetch } from "@/lib/safe-fetch";
import { scoreBusiness } from "@/lib/scoring";

describe("areas", () => {
  it("understands ZIPs, cities, regions and points", () => {
    expect(resolveArea("91401")?.label).toBe("Van Nuys, CA 91401");
    expect(resolveArea("Van Nuys, California")?.label).toBe("Van Nuys, CA");
    expect(resolveArea("San Fernando Valley")?.lat).toBeCloseTo(34.21);
    expect(resolveArea("34.2, -118.4")).toMatchObject({ lat: 34.2, lng: -118.4 });
    expect(resolveArea("nowhere at all")).toBeNull();
  });
  it("measures distance", () => expect(milesBetween(34.05, -118.24, 34.2, -118.45)).toBeCloseTo(15.8, 0));
});

type Row = Parameters<typeof toBusiness>[0];
const row = (over: Partial<Row> = {}): Row => ({
  id: "1", geometry: { coordinates: [-118.4, 34.2] }, names: { primary: "Ace Plumbing" }, confidence: 0.9, websites: ["https://facebook.com/ace"], emails: null, phones: ["+18185550100"], socials: null, brand: null, addresses: null, sources: [{ dataset: "meta", license: null }], operating_status: "open", taxonomy: { primary: "plumbing", hierarchy: ["services_and_business", "home_service", "plumbing"] }, ...over,
});

describe("directory rows", () => {
  it("treats a social page as having no website", () => {
    expect(toBusiness(row(), 1, ["home"])).toMatchObject({ website: null, socials: ["https://facebook.com/ace"] });
  });
  it("skips closed, doubtful and off-topic listings", () => {
    expect(toBusiness(row({ operating_status: "permanently_closed" }), 1, ["home"])).toBeNull();
    expect(toBusiness(row({ confidence: 0.1 }), 1, ["home"])).toBeNull();
    expect(toBusiness(row(), 1, ["food"])).toBeNull();
  });
  it("cleans web addresses", () => {
    expect(cleanUrl("example.com")).toBe("https://example.com/");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(isSocial("https://m.facebook.com/x")).toBe(true);
    expect(isSocial("https://notfacebook.com")).toBe(false);
  });
});

describe("fetching strangers' websites", () => {
  it("refuses private addresses", async () => {
    for (const ip of ["127.0.0.1", "10.1.1.1", "169.254.169.254", "192.168.0.1", "::1", "fd00::1", "::ffff:127.0.0.1"]) expect(isPublicAddress(ip)).toBe(false);
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    for (const url of ["http://127.0.0.1/", "http://localhost/", "http://[::1]/", "http://2130706433/"]) {
      await expect(safeFetch(url, { maxBytes: 1000, accept: "*/*" })).rejects.toMatchObject({ kind: "private" });
    }
  });
});

describe("checking a website", () => {
  let server: http.Server;
  let base = "";
  beforeAll(async () => {
    process.env.ALLOW_PRIVATE_FETCH = "1";
    server = http.createServer((req, res) => {
      const pages: Record<string, [number, string]> = {
        "/old": [200, "<title>Home</title><font>Old site</font><p>© 2012</p>"],
        "/gone": [404, "no"],
        "/blocked": [403, "no"],
        "/robots.txt": [200, "User-agent: *\nDisallow: /private"],
        "/private": [200, "<p>secret</p>"],
        "/loop": [302, ""],
      };
      const [status, body] = pages[req.url!] ?? [404, ""];
      res.writeHead(status, { "content-type": req.url === "/robots.txt" ? "text/plain" : "text/html", ...(status === 302 ? { location: "/loop" } : {}) }).end(body);
    }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    delete process.env.ALLOW_PRIVATE_FETCH;
    server.close();
  });
  const audit = (path: string) => auditWebsite({ website: base + path, socials: [], contractor: true });

  it("finds real problems", async () => {
    const a = await audit("/old");
    expect(a.state).toBe("ok");
    expect(a.need).toBe(60);
    expect(a.findings).toContain("Not set up for phones");
    expect(a.findings).toContain("No contractor license number on the front page");
  });
  it("doesn't call a site broken when it only blocks us", async () => {
    expect((await audit("/gone")).state).toBe("broken");
    expect((await audit("/blocked")).state).toBe("unknown");
    expect((await audit("/private")).state).toBe("unknown");
    expect((await audit("/loop")).state).toBe("unknown");
  });
  it("leaves unknown sites unscored", () => {
    const b = { phone: "1", email: null, confidence: 0.9, attribution: "meta, Overture-signals", address: "x" };
    expect(scoreBusiness({ ...b, audit: { state: "unknown", note: "", findings: [], need: null } }).score).toBeNull();
    expect(scoreBusiness({ ...b, audit: { state: "none", note: "No website listed", findings: [], need: 60 } }).score).toBe(87);
  });
});

describe("outreach", () => {
  it("offers a sample only when there is one and always carries the legal footer", () => {
    const o = { business: { name: "Ace", contactName: null, category: null, city: null }, audit: null, sender: "Sam", company: "Studio" };
    expect(templateEmail({ ...o, hasSample: true }).body).toContain("[LINK]");
    expect(templateEmail({ ...o, hasSample: false }).body).not.toContain("[LINK]");
    expect(emailFooter({ company: "Studio", postalAddress: "PO Box 1", optOutUrl: "https://x/o/t" })).toMatch(/PO Box 1[\s\S]*https:\/\/x\/o\/t/);
  });
});

describe("directory reads", () => {
  it("retries when the connection drops partway", async () => {
    let calls = 0;
    const server = http.createServer((req, res) => {
      if (++calls === 1) return void req.socket.destroy();
      res.writeHead(206).end(req.headers.range);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      const file = remoteFile(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`, 100, 1);
      expect(Buffer.from(await file.slice(10, 20)).toString()).toBe("bytes=10-19");
      expect(calls).toBe(2);
    } finally {
      server.close();
    }
  });
});
