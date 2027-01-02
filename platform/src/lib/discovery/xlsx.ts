import { inflateRawSync } from "node:zlib";

const MAX = 300_000_000;

/** Unpacks the named files of a zip archive held in memory. */
function unzip(zip: Buffer, want: (name: string) => boolean) {
  const files = new Map<string, string>();
  const end = zip.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"));
  if (end < 0) throw new Error("The workbook arrived incomplete");
  let at = zip.readUInt32LE(end + 16);
  for (let n = zip.readUInt16LE(end + 10); n > 0; n--) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    if (!want(name)) continue;
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(start, start + size);
    files.set(name, (method ? inflateRawSync(data, { maxOutputLength: MAX }) : data).toString("utf8"));
  }
  return files;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (xml: string) => xml.replace(/<[^>]*>/g, "").replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => (hex || dec ? String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)) : ENTITIES[name] ?? m));
const column = (ref: string) => [...ref].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Reads the rows of an Excel file's first sheet as text. Covers plain tables, which is all the state sends. */
export function* xlsxRows(file: Buffer): Generator<string[]> {
  const files = unzip(file, (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/[^/]+\.xml$/.test(n));
  const shared = [...(files.get("xl/sharedStrings.xml") ?? "").matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)].map((m) => plain(m[1]));
  const sheet = files.get([...files.keys()].filter((n) => n.startsWith("xl/worksheets/")).sort()[0]) ?? "";
  for (const [, row] of sheet.matchAll(/<(?:\w+:)?row\b[^>]*>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const cells: string[] = [];
    for (const [, attrs, body = ""] of row.matchAll(/<(?:\w+:)?c\b((?:[^>/]|\/(?!>))*)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const ref = attrs.match(/\br="([A-Z]+)/)?.[1];
      const value = plain(body.match(/<(?:\w+:)?(?:v|is)>([\s\S]*?)<\/(?:\w+:)?(?:v|is)>/)?.[1] ?? "");
      cells[ref ? column(ref) : cells.length] = value && /\bt="s"/.test(attrs) ? (shared[Number(value)] ?? "") : value;
    }
    yield Array.from(cells, (c) => c ?? "");
  }
}
