import { describe, expect, it } from "vitest";
import { joinListings } from "@/lib/discovery/contractors";
import type { Contractor } from "@/lib/db/schema";
import { CLASSES, classLabel, csvRows, isCurrent, properName, readHeader, sameBusiness, toLicense } from "@/lib/discovery/licenses";
import { tradeFor } from "@/lib/site/trades";

const HEADER = "LicenseNo,LastUpdate,BusinessName,BUS-NAME-2,FullBusinessName,MailingAddress,City,State,County,ZIPCode,country,BusinessPhone,BusinessType,IssueDate,ReissueDate,ExpirationDate,InactivationDate,ReactivationDate,PendingSuspension,PendingClassRemoval,PendingClassReplace,PrimaryStatus,SecondaryStatus,Classifications(s),AsbestosReg,WorkersCompCoverageType";
const ROW = '99000001,12/01/2026,"ACE ROOTER, INC",,"ACE ROOTER, INC",12 ELM ST #B,VAN NUYS,CA,Los Angeles,91401-1234,,(818) 555 0100,Corporation,03/04/1998,,03/31/2028,,,,,,CLEAR,,C36| C-20 |B-2,,Exempt';
async function* pieces(text: string, size: number) { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); }
const parse = async (text: string, size = 7) => { const out: string[][] = []; for await (const r of csvRows(pieces(text, size))) out.push(r); return out; };

describe("the state's contractor list", () => {
  it("reads rows however the download is split up", async () => {
    const rows = await parse(`\uFEFF${HEADER}\r\n${ROW}\r\n`, 1);
    expect(rows).toHaveLength(2);
    expect(await parse('a,"say ""hi""\nthere",\n')).toEqual([["a", 'say "hi"\nthere', ""]]);
    const { at, skip } = readHeader(rows[0]);
    expect(skip).toBe(true);
    expect(toLicense(rows[1], at)).toEqual({
      licenseNo: "99000001", name: "Ace Rooter, Inc", otherNames: [], mailingAddress: "12 Elm St #B", city: "Van Nuys", postcode: "91401", county: "Los Angeles", phone: "8185550100",
      entity: "Corporation", issuedOn: "1998-03-04", expiresOn: "2028-03-31", status: "CLEAR", classes: ["C36", "C20", "B2"], workersComp: "Exempt",
    });
  });
  it("copes without a header row and refuses anything else", async () => {
    const [row] = await parse(ROW);
    const { at, skip } = readHeader(row);
    expect(skip).toBe(false);
    expect(toLicense(row, at)?.classes).toEqual(["C36", "C20", "B2"]);
    expect(() => readHeader(["<html>"])).toThrow(/License Master/);
    expect(() => readHeader(["LicenseNo", "Name"])).toThrow(/columns are missing/);
  });
  it("tidies capitals", () => {
    expect(properName("JMR PLUMBING & HVAC OF THE VALLEY LLC")).toBe("JMR Plumbing & HVAC of the Valley LLC");
    expect(properName("O'NEIL'S TREE SERVICE")).toBe("O'neil's Tree Service");
  });
  it("only counts licenses in good standing", () => {
    expect(isCurrent({ status: "CLEAR", expiresOn: "2027-01-01" }, "2027-01-01")).toBe(true);
    expect(isCurrent({ status: "CLEAR", expiresOn: "2026-12-31" }, "2027-01-01")).toBe(false);
    expect(isCurrent({ status: "Work Comp Susp", expiresOn: "2028-01-01" }, "2027-01-01")).toBe(false);
  });
  it("gives every trade a fitting design", () => {
    for (const [code, label] of CLASSES) expect(tradeFor(classLabel(code)).id, label).toMatch(/plumbing|electrical|hvac|roofing|garden/);
  });
});

describe("matching a license to a business", () => {
  const license = { name: "Ace Rooter, Inc", otherNames: ["Delgado Raymond"], phone: "8185550100", postcode: "91401" };
  const is = (name: string, phone: string | null, postcode: string | null) => sameBusiness({ name, phone, postcode }, license);
  it("accepts a shared number with a shared name, or the same name in the same ZIP", () => {
    expect(is("Ace Plumbing and Rooter", "+1 818-555-0100", null)).toBe(true);
    expect(is("Ray Delgado Plumbing", "(818) 555-0100", "91316")).toBe(true);
    expect(is("ACE ROOTER", null, "91401-0001")).toBe(true);
  });
  it("refuses a number or a name on its own", () => {
    expect(is("Valley Rooter Service", "8185550100", "91401")).toBe(false);
    expect(is("Ace Rooter", "8185550199", "90001")).toBe(false);
  });
  it("takes websites from listings and leaves the rest as not looked up", () => {
    const c = (licenseNo: string, name: string, phone: string) => ({ licenseNo, name, otherNames: [], phone, postcode: "91401", status: "CLEAR", expiresOn: null, classes: ["C36"] }) as unknown as Contractor;
    const listing = { directoryId: "x", name: "Ace Rooter", phone: "+18185550100", postcode: "91405", website: "https://ace.example/", confidence: 0.9 } as never;
    const finds = joinListings([{ contractor: c("1", "Ace Rooter Inc", "8185550100"), category: "Plumbing", miles: 1 }, { contractor: c("2", "Budget Drains", "8185550101"), category: "Plumbing", miles: 2 }], [listing]);
    expect(finds.map((f) => [f.license?.licenseNo, f.listing?.website ?? null])).toEqual([["1", "https://ace.example/"], ["2", null]]);
  });
});
