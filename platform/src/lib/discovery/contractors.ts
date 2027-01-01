import "server-only";
import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import zipcodes from "zipcodes";
import { today } from "@/lib/data";
import { getDb, schema } from "@/lib/db";
import type { Contractor } from "@/lib/db/schema";
import { USER_AGENT } from "@/lib/safe-fetch";
import { milesBetween, type FoundBusiness } from "./directory";
import { CONTRACTOR, classLabel, COUNTIES, csvRows, isCurrent, ListProblem, nameKey, phoneKey, readHeader, sameBusiness, toLicense, type LicenseRow } from "./licenses";

const { businesses, contractors, settings } = schema;

/** The state's free "License Master" file: every current contractor license, about 80 MB. */
const LIST_URL = process.env.CONTRACTOR_LIST_URL || "https://www.cslb.ca.gov/OnlineServices/DataPortal/DownLoadFile.ashx?fName=MasterLicenseData&type=C";
/** The whole state has about 240,000. Far fewer means the download was cut short. */
const WHOLE_STATE = Number(process.env.CONTRACTOR_LIST_MIN) || 150_000;
const KEY = "contractorList";
const GIVE_UP_MS = 30 * 60_000;

export type ListState = { status: "none" | "loading" | "ready" | "failed"; counties: string[]; kept: number; loadedAt: string | null; startedAt: string | null; error: string | null; /** How many the last list had for the same counties. */ compare?: number };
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
  const picked = COUNTIES.filter((c) => counties.includes(c));
  // A different choice of counties cannot be compared with the last one.
  const same = picked.join() === before.counties.join();
  const state: ListState = { ...before, status: "loading", counties: picked, compare: same ? before.kept : 0, startedAt: new Date().toISOString(), error: null };
  await saveState(state);
  return state;
}

/** Runs a load to its end and records how it went. The old list stays in use if it fails. */
export async function runLoad(state: ListState, source?: ReadableStream<Uint8Array>) {
  try {
    for (let attempt = 1; ; attempt++) {
      try {
        const kept = source ? await store(source, state, 1) : await store(await download(), state, WHOLE_STATE);
        await saveState({ ...state, status: "ready", kept, loadedAt: new Date().toISOString() });
        break;
      } catch (e) {
        if (source || e instanceof ListProblem || attempt === 3) throw e;
      }
    }
  } catch (e) {
    console.error("Contractor list:", e);
    await saveState({ ...state, status: "failed", error: e instanceof ListProblem ? e.message : source ? "The file couldn't be read all the way through. Try again." : "The state's website couldn't be reached. Try again later." });
    return;
  }
  // The list is usable either way, so a problem here only means fewer matches until the next search.
  await linkSaved().catch((e) => console.error("Contractor list matching:", e));
}

async function download() {
  const res = await fetch(LIST_URL, { headers: { "User-Agent": USER_AGENT }, cache: "no-store", signal: AbortSignal.timeout(GIVE_UP_MS) });
  if (!res.ok || !res.body) throw new Error(`License list returned ${res.status}`);
  if (/html/.test(res.headers.get("content-type") ?? "")) throw new ListProblem("The state's website sent a web page instead of the list. Try again later, or load the file by hand.");
  return res.body;
}

async function store(body: ReadableStream<Uint8Array>, { counties, compare = 0 }: ListState, atLeast: number) {
  const db = await getDb();
  const loadedAt = new Date();
  const wanted = new Set(counties);
  const decoder = new TextDecoder();
  async function* text() {
    for await (const part of body as unknown as AsyncIterable<Uint8Array>) yield decoder.decode(part, { stream: true });
    yield decoder.decode();
  }

  let columns: Map<string, number> | null = null;
  let seen = 0;
  let kept = 0;
  let batch = new Map<string, LicenseRow>();
  const flush = async () => {
    if (!batch.size) return;
    const set = Object.fromEntries(Object.entries({ name: "name", otherNames: "other_names", mailingAddress: "mailing_address", city: "city", postcode: "postcode", county: "county", phone: "phone", entity: "entity", issuedOn: "issued_on", expiresOn: "expires_on", status: "status", classes: "classes", workersComp: "workers_comp", loadedAt: "loaded_at" }).map(([k, c]) => [k, sql.raw(`excluded.${c}`)]));
    await db.insert(contractors).values([...batch.values()].map((r) => ({ ...r, loadedAt }))).onConflictDoUpdate({ target: contractors.licenseNo, set });
    kept += batch.size;
    batch = new Map();
  };
  for await (const cells of csvRows(text())) {
    if (!columns) {
      const header = readHeader(cells);
      columns = header.at;
      if (header.skip) continue;
    }
    const row = toLicense(cells, columns);
    if (!row) continue;
    seen++;
    if (!wanted.has(row.county)) continue;
    batch.set(row.licenseNo, row);
    if (batch.size === 500) await flush();
  }
  await flush();
  if (seen < atLeast) throw new Error(`Only ${seen} licenses arrived`);
  if (!kept) throw new ListProblem(`The file has no contractors in ${counties.join(" or ")} County.`);
  if (kept < compare / 4) throw new ListProblem(`The file has only ${kept.toLocaleString("en-US")} contractors for those counties, far fewer than before, so the earlier list was kept.`);
  await db.delete(contractors).where(lt(contractors.loadedAt, loadedAt));
  return kept;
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
