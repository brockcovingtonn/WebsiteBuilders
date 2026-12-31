import "server-only";
import { parquetMetadataAsync, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { matchesGroups, humanCategory } from "./categories";
import { mapLimit } from "@/lib/util";

/**
 * Finds businesses in the Overture Maps "places" data: an open, monthly
 * directory whose licences (CDLA Permissive 2.0, Apache 2.0, CC0) allow the
 * records to be stored. Files are read directly from their public bucket with
 * range requests, so only the slices that cover the area are downloaded.
 */
const BUCKET = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/";

export type FoundBusiness = {
  directoryId: string;
  name: string;
  category: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  socials: string[];
  address: string | null;
  city: string | null;
  region: string | null;
  postcode: string | null;
  lat: number;
  lng: number;
  confidence: number | null;
  confirmedOpen: boolean;
  attribution: string;
  miles: number;
};

type Box = { west: number; east: number; south: number; north: number };
type RowGroup = { start: number; end: number; box: Box };
/** Only the row group outlines are kept: the full file metadata takes about 50 MB each. */
type Part = { url: string; size: number; groups: RowGroup[] };

type Row = {
  id: string;
  geometry: { coordinates: [number, number] };
  names: { primary: string } | null;
  confidence: number | null;
  websites: string[] | null;
  emails: string[] | null;
  phones: string[] | null;
  socials: string[] | null;
  brand: { names: { primary: string | null } | null } | null;
  addresses: { freeform: string | null; locality: string | null; postcode: string | null; region: string | null }[] | null;
  sources: { dataset: string; license: string | null }[] | null;
  operating_status: string | null;
  taxonomy: { primary: string | null; hierarchy: string[] | null } | null;
};

const COLUMNS = ["id", "geometry", "names", "confidence", "websites", "emails", "phones", "socials", "brand", "addresses", "sources", "operating_status", "taxonomy"];

const holder = globalThis as unknown as { __directory?: { at: number; parts: Promise<Part[]> } };

async function listLatest(): Promise<{ key: string; size: number }[]> {
  const get = async (query: string) => {
    const res = await fetch(`${BUCKET}?list-type=2&${query}`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Business directory returned ${res.status}`);
    return res.text();
  };
  const releases = [...(await get("prefix=release/&delimiter=/")).matchAll(/<Prefix>(release\/\d{4}-[^<]+)<\/Prefix>/g)].map((m) => m[1]).sort();
  const latest = releases.at(-1);
  if (!latest) throw new Error("No business directory release found.");
  const xml = await get(`prefix=${encodeURIComponent(`${latest}theme=places/type=place/`)}`);
  return [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].flatMap(([, c]) => {
    const key = c.match(/<Key>([^<]+\.parquet)<\/Key>/)?.[1];
    const size = Number(c.match(/<Size>(\d+)<\/Size>/)?.[1]);
    return key && size ? [{ key, size }] : [];
  });
}

/**
 * Reads slices of a remote file. On a slow server, unpacking one slice can take
 * long enough that the bucket closes the idle connection, so failed reads are retried.
 */
export function remoteFile(url: string, byteLength: number, pauseMs = 300) {
  return {
    byteLength,
    async slice(start: number, end = byteLength): Promise<ArrayBuffer> {
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await fetch(url, { headers: { Range: `bytes=${start}-${end - 1}` }, cache: "no-store" });
          if (res.status !== 206) throw new Error(`Business directory returned ${res.status}`);
          return await res.arrayBuffer();
        } catch (e) {
          if (attempt === 4) throw e;
          await new Promise((r) => setTimeout(r, pauseMs * attempt));
        }
      }
    },
  };
}

async function loadParts(): Promise<Part[]> {
  const files = await listLatest();
  return mapLimit(files, 2, async ({ key, size }) => {
    const url = BUCKET + key;
    const meta = await parquetMetadataAsync(remoteFile(url, size));
    let row = 0;
    const groups: RowGroup[] = [];
    for (const rg of meta.row_groups) {
      const stat = (name: string, end: "min_value" | "max_value") => {
        const col = rg.columns.find((c) => c.meta_data?.path_in_schema.join(".") === `bbox.${name}`);
        return Number(col?.meta_data?.statistics?.[end]);
      };
      const start = row;
      row += Number(rg.num_rows);
      groups.push({
        start,
        end: row,
        box: { west: stat("xmin", "min_value"), east: stat("xmax", "max_value"), south: stat("ymin", "min_value"), north: stat("ymax", "max_value") },
      });
    }
    return { url, size, groups };
  });
}

function getParts(): Promise<Part[]> {
  const day = 24 * 60 * 60 * 1000;
  if (!holder.__directory || Date.now() - holder.__directory.at > day) {
    const parts = loadParts();
    holder.__directory = { at: Date.now(), parts };
    parts.catch(() => (holder.__directory = undefined));
  }
  return holder.__directory.parts;
}

export function boxAround(lat: number, lng: number, miles: number): Box {
  const dLat = miles / 69;
  const dLng = miles / (69.17 * Math.max(0.1, Math.cos((lat * Math.PI) / 180)));
  return { west: lng - dLng, east: lng + dLng, south: lat - dLat, north: lat + dLat };
}

export function milesBetween(aLat: number, aLng: number, bLat: number, bLng: number) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 7917.5 * Math.asin(Math.sqrt(h));
}

export async function findBusinesses(opts: { lat: number; lng: number; radiusMiles: number; groups: string[] }) {
  const box = boxAround(opts.lat, opts.lng, opts.radiusMiles);
  const parts = await getParts();
  const overlaps = ({ box: b }: RowGroup) => b.west <= box.east && b.east >= box.west && b.south <= box.north && b.north >= box.south;

  let scanned = 0;
  const found: (FoundBusiness & { brand: boolean })[] = [];
  for (const part of parts) {
    const groups = part.groups.filter(overlaps);
    if (!groups.length) continue;
    const file = remoteFile(part.url, part.size);
    const metadata = await parquetMetadataAsync(file);
    await mapLimit(groups, 2, async (group) => {
      const rows = (await parquetReadObjects({
        file,
        metadata,
        compressors,
        columns: COLUMNS,
        rowStart: group.start,
        rowEnd: group.end,
      })) as unknown as Row[];
      for (const row of rows) {
        const [lng, lat] = row.geometry.coordinates;
        const miles = milesBetween(opts.lat, opts.lng, lat, lng);
        if (miles > opts.radiusMiles) continue;
        scanned++;
        const hit = toBusiness(row, miles, opts.groups);
        if (hit) found.push(hit);
      }
    });
  }

  return { scanned, businesses: dropChains(dropDuplicates(found)).sort((a, b) => a.miles - b.miles) };
}

export function toBusiness(row: Row, miles: number, groups: string[]) {
  const name = row.names?.primary?.trim();
  if (!name) return null;
  if (row.operating_status && row.operating_status !== "open") return null;
  if ((row.confidence ?? 0.5) < 0.5) return null;
  if (!matchesGroups(row.taxonomy?.hierarchy ?? [], groups)) return null;

  // A social profile listed as the website is really "no website".
  const links = (row.websites ?? []).map(cleanUrl).filter((u): u is string => !!u);
  const website = links.find((u) => !isSocial(u)) ?? null;
  const socials = [...new Set([...links.filter(isSocial), ...(row.socials ?? []).map(cleanUrl).filter((u): u is string => !!u)])];
  const address = row.addresses?.[0];
  const [lng, lat] = row.geometry.coordinates;

  return {
    directoryId: row.id,
    name: name.slice(0, 200),
    category: humanCategory(row.taxonomy?.primary),
    phone: row.phones?.[0] ?? null,
    email: row.emails?.[0]?.toLowerCase() ?? null,
    website,
    socials,
    address: address?.freeform ?? null,
    city: address?.locality ?? null,
    region: address?.region?.replace(/^US-/, "") ?? null,
    postcode: address?.postcode ?? null,
    lat,
    lng,
    confidence: row.confidence,
    confirmedOpen: row.operating_status === "open",
    attribution: [...new Set((row.sources ?? []).map((s) => s.dataset))].join(", "),
    miles,
    brand: !!row.brand?.names?.primary,
  };
}

const SOCIAL = /(^|\.)(facebook|fb|instagram|twitter|x|tiktok|linkedin|youtube|yelp|linktr|nextdoor|pinterest)\.(com|ee|me)$/i;

export function isSocial(url: string) {
  try {
    return SOCIAL.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function cleanUrl(value: string | null | undefined): string | null {
  if (!value?.trim()) return null;
  const text = value.trim();
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");

function dropDuplicates<T extends FoundBusiness>(list: T[]): T[] {
  const seen = new Map<string, T>();
  for (const b of list) {
    const key = `${b.name.toLowerCase().replace(/[^a-z0-9]/g, "")}|${b.phone ?? b.address ?? b.directoryId}`;
    const prev = seen.get(key);
    if (!prev || (b.confidence ?? 0) > (prev.confidence ?? 0)) seen.set(key, b);
  }
  return [...seen.values()];
}

/** Chains don't buy websites from a local studio. */
function dropChains<T extends FoundBusiness & { brand: boolean }>(list: T[]): T[] {
  const names = new Map<string, number>();
  const hosts = new Map<string, number>();
  const nameKey = (b: T) => b.name.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const b of list) {
    names.set(nameKey(b), (names.get(nameKey(b)) ?? 0) + 1);
    if (b.website) hosts.set(host(b.website), (hosts.get(host(b.website)) ?? 0) + 1);
  }
  return list.filter((b) => !b.brand && names.get(nameKey(b))! < 4 && (!b.website || hosts.get(host(b.website))! < 4));
}
