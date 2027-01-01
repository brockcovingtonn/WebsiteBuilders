import "server-only";
import { once } from "node:events";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import zipcodes from "zipcodes";
import { today } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import type { Contractor } from "@/lib/db/schema";
import { USER_AGENT } from "@/lib/safe-fetch";
import { milesBetween, type FoundBusiness } from "./directory";
import { CONTRACTOR, classLabel, COUNTIES, csvRows, isCurrent, ListProblem, nameKey, phoneKey, readHeader, sameBusiness, toLicense, type LicenseRow } from "./licenses";
import { xlsxRows } from "./xlsx";

const { businesses, contractors, settings } = schema;

/** The state's "License Master" link: every contractor in California, about 80 MB. Its server hangs up after two and a half minutes, finished or not. */
const LIST_URL = process.env.CONTRACTOR_LIST_URL || "https://www.cslb.ca.gov/OnlineServices/DataPortal/DownLoadFile.ashx?fName=MasterLicenseData&type=C";
const MAX_WORKBOOK = 60_000_000;
const KEY = "contractorList";
const GIVE_UP_MS = 30 * 60_000;

export type ListState = { status: "none" | "loading" | "ready" | "failed"; counties: string[]; kept: number; loadedAt: string | null; startedAt: string | null; error: string | null; /** Counties to keep from a whole-state load. */ wanted?: string[] };
const EMPTY: ListState = { status: "none", counties: ["Los Angeles"], kept: 0, loadedAt: null, startedAt: null, error: null };

export async function listState(): Promise<ListState> {
  const [row] = await (await getDb()).select().from(settings).where(eq(settings.key, KEY));
  const state: ListState = row ? { ...EMPTY, ...JSON.parse(row.value) } : EMPTY;
  if (state.status === "loading" && Date.now() - Date.parse(state.startedAt ?? "") > GIVE_UP_MS) return { ...state, status: "failed", error: "Loading stopped before it finished. Try again." };
  return state;
}

async function saveState(state: ListState) {
  const value = JSON.stringify(state);
  await (await getDb()).insert(settings).values({ key: KEY, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

/** Marks a load as started, or returns null when one is already running. */
export async function beginLoad(counties: string[]): Promise<ListState | null> {
  const before = await listState();
  if (before.status === "loading") return null;
  const wanted = COUNTIES.filter((c) => counties.includes(c));
  const state: ListState = { ...before, status: "loading", wanted, startedAt: new Date().toISOString(), error: null };
  await saveState(state);
  return state;
}

/** Runs a load to its end and records how it went. The old list stays in use if it fails. */
export async function runLoad(state: ListState, upload?: ReadableStream<Uint8Array>) {
  try {
    const source = await open(upload ?? (await download()));
    // A county file holds only the trades someone picked, so it adds to the list. The whole-state file replaces it.
    const done = source.workbook ? await addToList(toRows(xlsxRows(source.workbook))) : await replaceList(state, fromMaster(source.chunks));
    await saveState({ ...state, status: "ready", ...done, loadedAt: new Date().toISOString() });
  } catch (e) {
    console.error("Contractor list:", e);
    await saveState({ ...state, status: "failed", error: e instanceof ListProblem ? e.message : upload ? "That file couldn't be read. Download it again and choose the new one." : "The state's website didn't send the list. Use a county file instead." });
    return;
  }
  // The list is usable either way, so a problem here only means fewer matches until the next search.
  await linkSaved().catch((e) => console.error("Contractor list matching:", e));
}

/** One try only: a public office's server shouldn't be hammered. The bytes are saved first, so a slow processor doesn't use up the time it allows. */
async function download() {
  const res = await fetch(LIST_URL, { headers: { "User-Agent": USER_AGENT }, cache: "no-store", signal: AbortSignal.timeout(200_000) });
  if (!res.ok || !res.body || /html/.test(res.headers.get("content-type") ?? "")) throw new Error(`License list returned ${res.status}`);
  const file = path.join(await mkdtemp(path.join(tmpdir(), "licenses-")), "list.csv");
  try {
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(file));
    const handle = createReadStream(file);
    // The open file stays readable until it is closed.
    await once(handle, "open");
    return Readable.toWeb(handle) as unknown as ReadableStream<Uint8Array>;
  } finally {
    await rm(path.dirname(file), { recursive: true, force: true });
  }
}

/** Tells an Excel file from a CSV by its first bytes. */
async function open(body: ReadableStream<Uint8Array>): Promise<{ workbook?: Buffer; chunks: AsyncIterable<Uint8Array> }> {
  const reader = (body as unknown as AsyncIterable<Uint8Array>)[Symbol.asyncIterator]();
  const first = await reader.next();
  if (first.done) throw new ListProblem("That file is empty.");
  const chunks = (async function* () {
    yield first.value;
    for (let next = await reader.next(); !next.done; next = await reader.next()) yield next.value;
  })();
  if (first.value[0] !== 0x50 || first.value[1] !== 0x4b) return { chunks };
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const c of chunks) {
    size += c.length;
    if (size > MAX_WORKBOOK) throw new ListProblem("That Excel file is too big. Pick fewer trades or one county.");
    parts.push(c);
  }
  return { workbook: Buffer.concat(parts), chunks };
}

async function* fromMaster(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<LicenseRow> {
  const decoder = new TextDecoder();
  async function* text() {
    for await (const part of chunks) yield decoder.decode(part, { stream: true });
    yield decoder.decode();
  }
  let last = "";
  for await (const row of toRows(csvRows(text()))) {
    last = row.licenseNo;
    yield row;
  }
  // Numbers are sorted as text, so a whole file ends with one that starts with 99.
  if (!last.startsWith("99")) throw new ListProblem("The state's website cut the file short. Use a county file instead.");
}

async function* toRows(rows: AsyncIterable<string[]> | Iterable<string[]>): AsyncGenerator<LicenseRow> {
  let columns: Map<string, number> | null = null;
  for await (const cells of rows) {
    if (!columns) {
      const header = readHeader(cells);
      columns = header.at;
      if (header.skip) continue;
    }
    const row = toLicense(cells, columns);
    if (row) yield row;
  }
}

async function saveRows(rows: AsyncIterable<LicenseRow>, loadedAt: Date, keep: (r: LicenseRow) => boolean) {
  const db = await getDb();
  const set = Object.fromEntries(Object.entries({ name: "name", mailingAddress: "mailing_address", city: "city", postcode: "postcode", county: "county", phone: "phone", entity: "entity", issuedOn: "issued_on", expiresOn: "expires_on", status: "status", classes: "classes", workersComp: "workers_comp", loadedAt: "loaded_at" }).map(([k, c]) => [k, sql.raw(`excluded.${c}`)]));
  let batch = new Map<string, LicenseRow>();
  const flush = async () => {
    // County files leave out trading names, so ones we already have are kept.
    if (batch.size) await db.insert(contractors).values([...batch.values()].map((r) => ({ ...r, loadedAt }))).onConflictDoUpdate({ target: contractors.licenseNo, set: { ...set, otherNames: sql`case when excluded.other_names = '{}' then ${contractors.otherNames} else excluded.other_names end` } });
    batch = new Map();
  };
  for await (const row of rows) {
    if (!keep(row)) continue;
    batch.set(row.licenseNo, row);
    if (batch.size === 500) await flush();
  }
  await flush();
  const [{ n }] = await db.select({ n: count() }).from(contractors).where(gte(contractors.loadedAt, loadedAt));
  return n;
}

async function replaceList({ wanted: counties = [], counties: had, kept: before }: ListState, rows: AsyncIterable<LicenseRow>) {
  const loadedAt = new Date();
  const kept = await saveRows(rows, loadedAt, (r) => counties.includes(r.county));
  if (!kept) throw new ListProblem(`The list has no contractors in ${counties.join(" or ")} County.`);
  // Only the same counties can be compared.
  if (kept < before / 2 && had.every((c) => counties.includes(c))) throw new ListProblem(`The list has only ${kept.toLocaleString("en-US")} contractors for those counties, far fewer than before, so the earlier one was kept.`);
  await (await getDb()).delete(contractors).where(lt(contractors.loadedAt, loadedAt));
  return { kept, counties };
}

async function addToList(rows: AsyncIterable<LicenseRow>) {
  if (!(await saveRows(rows, new Date(), () => true))) throw new ListProblem("That file has no contractors in it.");
  const all = await (await getDb()).select({ county: contractors.county, n: count() }).from(contractors).groupBy(contractors.county).orderBy(desc(count()));
  return { kept: all.reduce((n, c) => n + c.n, 0), counties: all.map((c) => c.county) };
}

/** Current license holders near a place. The list has no map points, so distance is to the middle of their mailing ZIP. */
export async function contractorsNear(o: { lat: number; lng: number; radiusMiles: number; classes: string[] }) {
  const db = await getDb();
  const zips = (await db.selectDistinct({ zip: contractors.postcode }).from(contractors).where(isNotNull(contractors.postcode))).flatMap(({ zip }) => {
    const at = zipcodes.lookup(zip!);
    const miles = at ? milesBetween(o.lat, o.lng, at.latitude, at.longitude) : Infinity;
    return miles <= o.radiusMiles ? [[zip!, miles] as const] : [];
  });
  if (!zips.length) return { scanned: 0, list: [] };
  const miles = new Map(zips);
  const rows = await db.select().from(contractors).where(inArray(contractors.postcode, [...miles.keys()]));
  const day = today();
  const list = rows
    .filter((c) => isCurrent(c, day) && c.classes.some((k) => o.classes.includes(k)))
    .map((c) => ({ contractor: c, category: classLabel(o.classes.find((k) => c.classes.includes(k))!), miles: miles.get(c.postcode!)! }))
    .sort((a, b) => a.miles - b.miles);
  return { scanned: rows.length, list };
}

type Named = { name: string; phone: string | null; postcode: string | null };
/** For each item, the one license that is clearly theirs, if there is exactly one that's current. */
export function pickLicense<T extends Named>(item: T, candidates: Contractor[], day: string): Contractor | null {
  const hits = candidates.filter((c) => sameBusiness(item, c));
  const current = hits.filter((c) => isCurrent(c, day));
  const best = current.length ? current : hits;
  return best.length === 1 ? best[0] : null;
}

/** Possible licenses for many businesses at once, by phone number or by name within a ZIP. */
export async function licensesFor<T extends Named>(items: T[]): Promise<Map<T, Contractor>> {
  const out = new Map<T, Contractor>();
  if (!items.length) return out;
  const db = await getDb();
  const day = today();
  for (let i = 0; i < items.length; i += 500) {
    const part = items.slice(i, i + 500);
    const phones = [...new Set(part.map((b) => phoneKey(b.phone)).filter((p) => p.length === 10))];
    const zips = [...new Set(part.map((b) => b.postcode?.slice(0, 5)).filter((z): z is string => !!z))];
    const found = phones.length || zips.length ? await db.select().from(contractors).where(or(phones.length ? inArray(contractors.phone, phones) : undefined, zips.length ? inArray(contractors.postcode, zips) : undefined)) : [];
    const index = indexLicenses(found);
    for (const b of part) {
      const hit = pickLicense(b, index(b), day);
      if (hit) out.set(b, hit);
    }
  }
  return out;
}

function indexLicenses(list: Contractor[]) {
  const by = new Map<string, Contractor[]>();
  const add = (k: string, c: Contractor) => by.set(k, [...(by.get(k) ?? []), c]);
  for (const c of list) {
    if (c.phone) add(c.phone, c);
    for (const n of new Set([c.name, ...c.otherNames].map(nameKey))) add(`${n}|${c.postcode}`, c);
  }
  return (b: Named) => [...new Set([...(by.get(phoneKey(b.phone)) ?? []), ...(by.get(`${nameKey(b.name)}|${b.postcode?.slice(0, 5)}`) ?? [])])];
}

/** Adds licenses to California trade businesses saved before the list was loaded. */
export async function linkSaved() {
  const db = await getDb();
  const rows = await db.select({ id: businesses.id, name: businesses.name, phone: businesses.phone, postcode: businesses.postcode, category: businesses.category }).from(businesses).where(and(isNull(businesses.licenseNo), eq(businesses.sample, false), or(eq(businesses.region, "CA"), isNull(businesses.region))));
  for (const [b, c] of await licensesFor(rows.filter((r) => CONTRACTOR.test(r.category ?? "") || !r.category))) {
    await db.update(businesses).set({ licenseNo: c.licenseNo }).where(and(eq(businesses.id, b.id), isNull(businesses.licenseNo)));
  }
}

export type Find = { listing: FoundBusiness | null; license: Contractor | null; category: string | null };

/** Joins license holders with directory listings, which is where websites and street addresses come from. */
export function joinListings(list: { contractor: Contractor; category: string; miles: number }[], listings: FoundBusiness[]): (Find & { miles: number })[] {
  const index = indexLicenses(list.map((l) => l.contractor));
  const day = today();
  const byLicense = new Map<string, FoundBusiness>();
  for (const b of listings) {
    const hit = pickLicense(b, index(b), day);
    if (!hit) continue;
    const prev = byLicense.get(hit.licenseNo);
    if (!prev || (b.confidence ?? 0) > (prev.confidence ?? 0)) byLicense.set(hit.licenseNo, b);
  }
  return list.map(({ contractor, category, miles }) => ({ license: contractor, category, miles, listing: byLicense.get(contractor.licenseNo) ?? null }));
}

/** Saves search results. Businesses already saved keep everything the team entered. */
export async function saveFinds(searchId: string, finds: Find[]) {
  const db = await getDb();
  const numbers = finds.flatMap((f) => f.license?.licenseNo ?? []);
  const saved = new Map<string, typeof businesses.$inferSelect>();
  for (let i = 0; i < numbers.length; i += 1000) {
    for (const b of await db.select().from(businesses).where(inArray(businesses.licenseNo, numbers.slice(i, i + 1000)))) {
      // Two listings can share a license; the one with a real listing is the one to keep updating.
      const prev = saved.get(b.licenseNo!);
      if (!prev || prev.directoryId?.startsWith("cslb:")) saved.set(b.licenseNo!, b);
    }
  }
  const taken = new Set<string>();
  const ids = finds.flatMap((f) => f.listing?.directoryId ?? []);
  for (let i = 0; i < ids.length; i += 1000) for (const b of await db.select({ id: businesses.directoryId }).from(businesses).where(inArray(businesses.directoryId, ids.slice(i, i + 1000)))) taken.add(b.id!);

  const fresh: (typeof businesses.$inferInsert)[] = [];
  for (const { listing: l, license: c, category } of finds) {
    const known = c && saved.get(c.licenseNo);
    const fromList = known?.directoryId?.startsWith("cslb:");
    if (known && (!l || (fromList && !taken.has(l.directoryId)))) {
      // First sighting of a listing for someone we only knew from the license list: fill the gaps.
      const gaps = l ? {
        directoryId: l.directoryId, origin: "directory" as const, attribution: l.attribution, confidence: l.confidence, lat: l.lat, lng: l.lng,
        address: known.address ?? l.address, email: known.email ?? l.email, website: known.website ?? l.website, socials: known.socials.length ? known.socials : l.socials,
        websiteKnown: true, ...(known.website || (known.websiteKnown && !l.website) ? {} : { audit: null, auditedAt: null, score: null, scoreReasons: [] }),
      } : {};
      await db.update(businesses).set({ searchId, ...gaps }).where(eq(businesses.id, known.id));
      if (l) taken.add(l.directoryId);
      continue;
    }
    if (l) {
      fresh.push({
        directoryId: l.directoryId, searchId, origin: "directory", name: l.name, category: l.category ?? category, phone: l.phone ?? (c?.phone ? `+1${c.phone}` : null), email: l.email, website: l.website, socials: l.socials,
        address: l.address, city: l.city, region: l.region, postcode: l.postcode, lat: l.lat, lng: l.lng, confidence: l.confidence, attribution: l.attribution, licenseNo: c?.licenseNo ?? null,
      });
    } else if (c) {
      fresh.push({
        directoryId: `cslb:${c.licenseNo}`, searchId, origin: "license", name: c.name.slice(0, 200), category, phone: c.phone ? `+1${c.phone}` : null, city: c.city, region: "CA", postcode: c.postcode, licenseNo: c.licenseNo, websiteKnown: false,
      });
    }
  }
  let added = 0;
  for (let i = 0; i < fresh.length; i += 200) {
    const rows = await db
      .insert(businesses)
      .values(fresh.slice(i, i + 200))
      // Already known: only note that this search saw it, so nobody's edits are overwritten.
      .onConflictDoUpdate({ target: businesses.directoryId, set: { searchId, licenseNo: sql`coalesce(${businesses.licenseNo}, excluded.license_no)` } })
      .returning({ isNew: sql<boolean>`(xmax = 0)` });
    added += rows.filter((r) => r.isNew).length;
  }
  return added;
}

export async function getContractor(licenseNo: string | null) {
  if (!licenseNo) return null;
  const [c] = await (await getDb()).select().from(contractors).where(eq(contractors.licenseNo, licenseNo));
  return c ?? null;
}
