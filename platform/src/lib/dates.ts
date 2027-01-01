/** `inline` is for the middle of a sentence. */
export function ago(d: Date, inline = false) {
  const min = Math.round((Date.now() - d.getTime()) / 60_000);
  if (min < 1) return inline ? "just now" : "Just now";
  if (min < 60) return `${min} min ago`;
  if (min < 60 * 24) return `${Math.round(min / 60)} hr ago`;
  if (min < 60 * 24 * 7) return `${Math.round(min / 1440)} d ago`;
  return day(d);
}
export const day = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Los_Angeles" });

/** Calendar days as "2027-01-31", with no time zone to get wrong. */
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** The same day `n` years on; 29 February becomes the 28th. */
export function addYears(date: string, n: number) {
  const [y, rest] = [Number(date.slice(0, 4)) + n, date.slice(4)];
  const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
  return `${y}${rest === "-02-29" && !leap ? "-02-28" : rest}`;
}
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const dayOf = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
/** "Today", "Tomorrow", "3 days late" or the date. */
export function dueLabel(date: string, today: string) {
  const n = daysBetween(today, date);
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "1 day late" : n < 0 ? `${-n} days late` : dayOf(date);
}
