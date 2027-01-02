import { z } from "zod";
import { fail, signedIn } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { resolveArea } from "@/lib/discovery/area";
import { contractorsNear, joinListings, licensesFor, saveFinds, type Find } from "@/lib/discovery/contractors";
import { findBusinesses } from "@/lib/discovery/directory";
import { CONTRACTOR } from "@/lib/discovery/licenses";
import { SEARCH_LIMIT } from "@/lib/util";

const names = z.array(z.string().max(20)).max(30);

/** Searches the directory by kind of business, or the state license list by trade when `classes` is given. */
export const POST = signedIn(
  z.object({ area: z.string().min(2).max(120), radiusMiles: z.number().min(0.5).max(25), groups: names.default([]), classes: names.default([]) }).refine((b) => b.groups.length || b.classes.length),
  async ({ area, radiusMiles, groups, classes }) => {
    const place = resolveArea(area);
    if (!place) return fail('Couldn\'t find that place. Try a ZIP code, or a city and state like "Van Nuys, CA".', 422);

    const near = classes.length ? await contractorsNear({ ...place, radiusMiles, classes }) : null;
    if (near && !near.list.length) return Response.json({ ok: true, searchId: null, scanned: near.scanned, total: 0, kept: 0, added: 0 });

    let result;
    try {
      // Shops and yards are often a few miles from where a license is registered.
      result = await findBusinesses({ ...place, radiusMiles: near ? radiusMiles + 3 : radiusMiles, groups: near ? ["home"] : groups });
    } catch (e) {
      console.error(e);
      return fail("The business directory couldn't be reached. Try again in a minute.", 502);
    }

    let finds: (Find & { miles: number })[];
    if (near) finds = joinListings(near.list, result.businesses);
    else {
      const licenses = await licensesFor(result.businesses.filter((b) => b.region === "CA" && CONTRACTOR.test(b.category ?? "")));
      finds = result.businesses.map((b) => ({ listing: b, license: licenses.get(b) ?? null, category: b.category, miles: b.miles }));
    }
    // Over the limit, keep the ones without a website, then the nearest. Contractors with no listing at all come last: someone has to look those up.
    const rank = (f: Find) => (!f.listing ? 2 : f.listing.website ? 1 : 0);
    const kept = finds.sort((a, b) => rank(a) - rank(b) || a.miles - b.miles).slice(0, SEARCH_LIMIT);
    const scanned = near?.scanned ?? result.scanned;
    const [search] = await (await getDb())
      .insert(schema.searches)
      .values({ label: place.label, lat: place.lat, lng: place.lng, radiusMiles, groups: near ? classes.map((c) => `license:${c}`) : groups, scanned, kept: kept.length })
      .returning();
    const added = await saveFinds(search.id, kept);
    return Response.json({ ok: true, searchId: search.id, scanned, total: finds.length, kept: kept.length, added });
  },
);
