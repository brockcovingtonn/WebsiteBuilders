import { describe, expect, it } from "vitest";
import { cleanDomain, clientHost, DEFAULT_STEPS, parseSteps, renewalsDue } from "@/lib/care";
import { addYears } from "@/lib/dates";
import { nextStep, type Signals } from "@/lib/pipeline";

describe("launch checklist", () => {
  it("tells the client's steps from ours and skips empty lines", () => {
    expect(parseSteps("Send invoice\n\n  client:  Send your logo \nClient:\n")).toEqual([{ text: "Send invoice", forClient: false }, { text: "Send your logo", forClient: true }]);
    expect(parseSteps(DEFAULT_STEPS).filter((s) => s.forClient).length).toBeGreaterThan(2);
  });
});

describe("web addresses", () => {
  it("cleans what people paste", () => {
    for (const v of ["example.com", " https://www.Example.com/about?x=1 ", "example.com:443", "www.example.com."]) expect(cleanDomain(v)).toBe("example.com");
    for (const v of ["", "example", "two words.com", "-bad.com", "../etc", "127.0.0.1", "a.com/<script>".slice(5)]) expect(cleanDomain(v)).toBeNull();
  });
  it("only sends other people's domains to the live site", () => {
    const own = ["https://app.studio.com", undefined];
    expect(clientHost("www.ThreeOaks.com", own)).toBe("threeoaks.com");
    for (const h of ["app.studio.com", "app.studio.com:443", "localhost:4000", "10.0.0.4:4000", "[::1]:4000", "", null]) expect(clientHost(h, own)).toBeNull();
    // Not knowing our own address must never lock the team out.
    expect(clientHost("anything.com", [undefined, undefined])).toBeNull();
    expect(clientHost("anything.com", ["http://"])).toBeNull();
  });
});

describe("renewals", () => {
  it("lists late and upcoming ones, soonest first", () => {
    expect(renewalsDue({ renewalDate: "2027-03-01", domainRenewsOn: "2027-01-20" }, "2027-02-01", 30)).toEqual([{ kind: "domain", on: "2027-01-20" }, { kind: "plan", on: "2027-03-01" }]);
    expect(renewalsDue({ renewalDate: "2027-06-01", domainRenewsOn: null }, "2027-02-01", 30)).toEqual([]);
  });
  it("adds a year, leap days included", () => {
    expect(addYears("2027-12-31", 1)).toBe("2028-12-31");
    expect(addYears("2028-02-29", 1)).toBe("2029-02-28");
    expect(addYears("2028-02-29", 4)).toBe("2032-02-29");
  });
});

it("suggests the next step for a client", () => {
  const s: Signals = { stage: "client", followUpOn: null, followUpNote: null, hasSite: true, hasLink: true, sampleSeen: null, proposal: null, lastTouch: "2027-01-01", care: { requests: 2, step: "Send the first invoice", live: false } };
  expect(nextStep(s, "2027-01-01")).toEqual({ text: "Answer 2 change requests", now: true });
  expect(nextStep({ ...s, care: { ...s.care!, requests: 0 } }, "2027-01-01").text).toBe("To launch: Send the first invoice");
  expect(nextStep({ ...s, care: { requests: 0, step: null, live: true } }, "2027-01-01").now).toBe(false);
});
