/** Reading and matching California's contractor license list. Nothing here touches the network or database. */

/** License classes offered in the finder. Labels double as the business type, so they match a design in site/trades.ts. */
export const CLASSES: readonly (readonly [code: string, label: string])[] = [
  ["C36", "Plumbing"], ["C20", "Heating and air conditioning"], ["C10", "Electrical"], ["C39", "Roofing"], ["B", "General contractor"], ["B2", "Home remodeling"],
  ["C27", "Landscaping"], ["C49", "Tree service"], ["C53", "Swimming pool contractor"], ["D35", "Pool cleaning and repair"], ["C33", "Painting contractor"], ["C15", "Flooring contractor"], ["C54", "Tile contractor"],
  ["C8", "Concrete contractor"], ["C29", "Masonry contractor"], ["C13", "Fencing contractor"], ["C6", "Cabinet and millwork contractor"], ["C9", "Drywall contractor"], ["C17", "Glass contractor"],
  ["C46", "Solar contractor"], ["C28", "Lock and security contractor"], ["D28", "Door and gate contractor"],
];
const OTHER: Record<string, string> = {
  A: "General engineering contractor", C2: "Insulation contractor", C4: "Boiler contractor", C5: "Framing contractor", C7: "Low voltage contractor", C11: "Elevator contractor", C12: "Earthwork and paving contractor",
  C16: "Fire protection contractor", C21: "Demolition contractor", C22: "Asbestos abatement contractor", C23: "Ornamental metal contractor", C31: "Traffic control contractor", C32: "Parking and highway contractor", C34: "Pipeline contractor", C35: "Plastering contractor",
  C38: "Refrigeration contractor", C42: "Sanitation contractor", C43: "Sheet metal contractor", C45: "Sign contractor", C47: "Manufactured housing contractor", C50: "Reinforcing steel contractor",
  C51: "Structural steel contractor", C55: "Water conditioning contractor", C57: "Well drilling contractor", C60: "Welding contractor",
};
const LABEL = new Map<string, string>([...CLASSES, ...Object.entries(OTHER)]);
export const classLabel = (code: string) => LABEL.get(code) ?? "Specialty contractor";
export const COUNTIES = ["Los Angeles", "Ventura", "Orange", "Riverside", "San Bernardino", "San Diego", "Kern", "Santa Barbara"] as const;

/** Trades that need a license in California, going by a directory's business type. */
export const CONTRACTOR = /contract|plumb|electric|hvac|heating|roof|remodel|landscap|paint|floor|concrete|solar|builder|construction|pool|fenc|masonry/i;

/** The file's columns in order. The state has at times sent the file without its header row. */
const COLUMNS = ["LicenseNo", "LastUpdate", "BusinessName", "BUS-NAME-2", "FullBusinessName", "MailingAddress", "City", "State", "County", "ZIPCode", "country", "BusinessPhone", "BusinessType", "IssueDate", "ReissueDate", "ExpirationDate", "InactivationDate", "ReactivationDate", "PendingSuspension", "PendingClassRemoval", "PendingClassReplace", "PrimaryStatus", "SecondaryStatus", "Classifications(s)", "AsbestosReg", "WorkersCompCoverageType"];
const REQUIRED = ["LicenseNo", "BusinessName", "County", "ZIPCode", "BusinessPhone", "ExpirationDate", "PrimaryStatus", "Classifications(s)"];

/** The county download uses different names for the same columns. */
const ALIAS: Record<string, string> = { LicenseNumber: "LicenseNo", Address: "MailingAddress", "ZIP Code": "ZIPCode", PhoneNumber: "BusinessPhone", "Classification(s)": "Classifications(s)", Status: "PrimaryStatus" };

export class ListProblem extends Error {}

/** Splits CSV text arriving in pieces into rows. */
export async function* csvRows(chunks: AsyncIterable<string>): AsyncGenerator<string[]> {
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let closing = false;
  for await (const chunk of chunks) {
    for (const ch of chunk) {
      if (quoted) {
        if (closing) {
          closing = false;
          if (ch === '"') { cell += ch; continue; }
          quoted = false;
        } else {
          if (ch === '"') closing = true;
          else cell += ch;
          continue;
        }
      }
      if (ch === '"' && !cell) quoted = true;
      else if (ch === ",") { row.push(cell); cell = ""; }
      else if (ch === "\n") {
        row.push(cell);
        if (row.length > 1 || row[0]) yield row;
        row = [];
        cell = "";
      } else if (ch !== "\r" && ch !== "\uFEFF") cell += ch;
    }
  }
  row.push(cell);
  if (row.length > 1 || row[0]) yield row;
}

export type LicenseRow = {
  licenseNo: string;
  name: string;
  otherNames: string[];
  mailingAddress: string | null;
  city: string | null;
  postcode: string | null;
  county: string;
  phone: string | null;
  entity: string | null;
  issuedOn: string | null;
  expiresOn: string | null;
  status: string;
  classes: string[];
  workersComp: string | null;
};

/** Works out which column is which from the first row; `skip` says whether that row was a header. */
export function readHeader(first: string[]): { at: Map<string, number>; skip: boolean } {
  const names = first.map((c) => ALIAS[c.trim()] ?? c.trim());
  if (names[0] === "LicenseNo" || names.includes("LicenseNo")) {
    const at = new Map(names.map((n, i) => [n, i]));
    const missing = REQUIRED.filter((c) => !at.has(c));
    if (missing.length) throw new ListProblem(`The state changed its file: these columns are missing: ${missing.join(", ")}.`);
    return { at, skip: true };
  }
  const plausible = /^\d{1,8}$/.test(names[0]) && names.length >= COLUMNS.length && /^(\d{5}|$)/.test(names[9]) && !!toDay(names[15]) && /[a-z]/i.test(names[21]);
  if (!plausible) throw new ListProblem("That isn't the state's License Master file in CSV form.");
  return { at: new Map(COLUMNS.map((n, i) => [n, i])), skip: false };
}

export function toLicense(cells: string[], at: Map<string, number>): LicenseRow | null {
  const get = (name: string) => cells[at.get(name) ?? -1]?.trim().replace(/\s+/g, " ") || null;
  const licenseNo = get("LicenseNo");
  const name = get("BusinessName") ?? get("FullBusinessName");
  if (!licenseNo || !/^\d{1,8}$/.test(licenseNo) || !name) return null;
  const nice = properName(name);
  const phone = (get("BusinessPhone") ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return {
    licenseNo: String(Number(licenseNo)),
    name: nice,
    otherNames: [...new Set(["BUS-NAME-2", "FullBusinessName"].map((c) => properName(get(c) ?? "")))].filter((n) => n && n !== nice),
    mailingAddress: properName(get("MailingAddress") ?? "") || null,
    city: properName(get("City") ?? "") || null,
    postcode: get("ZIPCode")?.match(/^\d{5}/)?.[0] ?? null,
    county: properName(get("County") ?? ""),
    phone: /^[2-9]\d{9}$/.test(phone) ? phone : null,
    entity: get("BusinessType"),
    issuedOn: toDay(get("IssueDate")),
    expiresOn: toDay(get("ExpirationDate")),
    status: get("PrimaryStatus") ?? "Unknown",
    classes: [...new Set((get("Classifications(s)") ?? "").toUpperCase().split(/[^A-Z0-9-]+/).map((c) => c.replace(/-/g, "")).filter(Boolean))],
    workersComp: get("WorkersCompCoverageType"),
  };
}

function toDay(v: string | null): string | null {
  const us = v?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  const iso = v?.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  const [y, m, d] = us ? [us[3], us[1], us[2]] : iso ? iso.slice(1) : [];
  return y && Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31 ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : null;
}

const KEEP = /^(llc|lp|llp|hvac|ac|a\/c|ii|iii|iv|usa|la|dba|po|nw|ne|sw|se)$/i;
const SMALL = /^(and|of|the|for|by|in)$/i;
/** The list is in capitals. "ACE PLUMBING & HVAC INC" becomes "Ace Plumbing & HVAC Inc". */
export function properName(s: string) {
  if (/[a-z]/.test(s)) return s;
  return s.split(" ").map((w, i) => {
    const bare = w.replace(/[^A-Z/]/gi, "");
    if (KEEP.test(bare) || (/^[^AEIOUY]{2,4}$/.test(bare) && !/^(MR|MRS|DR|ST|JR|SR|BLVD|RD|LN|CT|PL|PKWY|HWY|STE|APT|N|S)$/.test(bare))) return w;
    if (i && SMALL.test(w)) return w.toLowerCase();
    return w.toLowerCase().replace(/(^|[^a-z0-9'])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  }).join(" ");
}

export const isCurrent = (l: { status: string; expiresOn: string | null }, today: string) => /^(clear|active)$/i.test(l.status) && (!l.expiresOn || l.expiresOn >= today);

export const phoneKey = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);
const FILLER = /\b(inc|incorporated|llc|corp|corporation|co|company|ltd|lp|llp|dba|the|and|of)\b/g;
const words = (name: string) => name.toLowerCase().replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, " ").replace(FILLER, " ").trim().split(/\s+/).filter(Boolean);
/** Word order is ignored, because the state lists sole owners last name first. */
export const nameKey = (name: string) => words(name).sort().join("");
/** Words that say what a contractor does rather than who they are. */
const GENERIC = /^(plumbing|plumber|heating|cooling|air|conditioning|hvac|ac|electric|electrical|roofing|construction|builders?|building|contractors?|contracting|services?|general|home|homes|remodeling|landscap(e|ing)|paint(ing)?|pools?|concrete|floor(ing|s)?|solar|design|group|systems?|repair|drain|rooter|fence|tile|tree|los|angeles|valley|california|socal|san|fernando)$/;

type Named = { name: string; phone: string | null; postcode: string | null };
/**
 * Whether a license belongs to a business. A shared phone number alone isn't
 * enough, and neither is a name alone: a wrong license on a site is worse than none.
 */
export function sameBusiness(b: Named, l: Pick<LicenseRow, "name" | "otherNames" | "phone" | "postcode">) {
  const names = [l.name, ...l.otherNames];
  const exact = !!nameKey(b.name) && names.some((n) => nameKey(n) === nameKey(b.name));
  if (!!l.phone && phoneKey(b.phone) === l.phone) {
    const mine = new Set(words(b.name).filter((w) => w.length > 2 && !GENERIC.test(w)));
    return exact || names.some((n) => words(n).some((w) => mine.has(w)));
  }
  return exact && !!b.postcode && b.postcode.slice(0, 5) === l.postcode;
}
