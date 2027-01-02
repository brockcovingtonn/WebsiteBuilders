import "server-only";
import zipcodes from "zipcodes";

export type Area = { label: string; lat: number; lng: number };

/** Turns "78704", "Austin, TX" or "30.25, -97.75" into a point. Works offline. */
export function resolveArea(input: string): Area | null {
  const text = input.trim();

  // Well-known regions that aren't a city of their own.
  if (/^(san fernando valley|sfv)\b/i.test(text)) return { label: "San Fernando Valley, CA", lat: 34.21, lng: -118.48 };

  const point = text.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (point) {
    const lat = Number(point[1]);
    const lng = Number(point[2]);
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { label: `${lat}, ${lng}`, lat, lng };
    return null;
  }

  const zip = text.match(/\b(\d{5})(?:-\d{4})?$/);
  if (zip) {
    const hit = zipcodes.lookup(zip[1]);
    if (hit) return { label: `${hit.city}, ${hit.state} ${hit.zip}`, lat: hit.latitude, lng: hit.longitude };
    return null;
  }

  const place = text.match(/^(.+?)[,\s]+([A-Za-z]{2})$/) ?? text.match(/^(.+?)\s*,\s*([A-Za-z ]+)$/);
  if (!place) return null;
  const state = stateCode(place[2]);
  if (!state) return null;
  const hits = zipcodes.lookupByName(place[1].trim(), state);
  if (!hits.length) return null;
  // The middle ZIP by location is a steadier "centre" than the first one listed.
  const mid = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return {
    label: `${hits[0].city}, ${hits[0].state}`,
    lat: mid(hits.map((h) => h.latitude)),
    lng: mid(hits.map((h) => h.longitude)),
  };
}

function stateCode(s: string): string | null {
  const t = s.trim();
  if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
  return STATES[t.toLowerCase()] ?? null;
}

const STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID",
  illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA",
  maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD",
  tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
  "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};
