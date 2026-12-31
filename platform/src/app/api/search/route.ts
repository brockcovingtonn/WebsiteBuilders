import { sql } from "drizzle-orm";
import { z } from "zod";
import { fail, signedIn } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { resolveArea } from "@/lib/discovery/area";
import { findBusinesses } from "@/lib/discovery/directory";
import { SEARCH_LIMIT } from "@/lib/util";

export const POST = signedIn(
  z.object({ area: z.string().min(2).max(120), radiusMiles: z.number().min(0.5).max(25), groups: z.array(z.string()).min(1).max(20) }),
  async ({ area, radiusMiles, groups }) => {
    const place = resolveArea(area);
    if (!place) return fail('Couldn\'t find that place. Try a ZIP code, or a city and state like "Van Nuys, CA".', 422);

    let result;
    try {
      result = await findBusinesses({ ...place, radiusMiles, groups });
    } catch (e) {
      console.error(e);
      return fail("The business directory couldn't be reached. Try again in a minute.", 502);
    }

    const total = result.businesses.length;
    // Over the limit, keep the ones without a website, then the nearest.
    const kept = result.businesses.sort((a, b) => Number(!!a.website) - Number(!!b.website) || a.miles - b.miles).slice(0, SEARCH_LIMIT);
    const db = await getDb();
    const [search] = await db
      .insert(schema.searches)
      .values({ label: place.label, lat: place.lat, lng: place.lng, radiusMiles, groups, scanned: result.scanned, kept: kept.length })
      .returning();

    let added = 0;
    for (let i = 0; i < kept.length; i += 200) {
      const rows = await db
        .insert(schema.businesses)
        .values(
          kept.slice(i, i + 200).map((b) => ({
            directoryId: b.directoryId,
            searchId: search.id,
            origin: "directory" as const,
            name: b.name,
            category: b.category,
            phone: b.phone,
            email: b.email,
            website: b.website,
            socials: b.socials,
            address: b.address,
            city: b.city,
            region: b.region,
            postcode: b.postcode,
            lat: b.lat,
            lng: b.lng,
            confidence: b.confidence,
            attribution: b.attribution,
          })),
        )
        // Already known: only note that this search saw it, so nobody's edits are overwritten.
        .onConflictDoUpdate({ target: schema.businesses.directoryId, set: { searchId: search.id } })
        .returning({ isNew: sql<boolean>`(xmax = 0)` });
      added += rows.filter((r) => r.isNew).length;
    }
    return Response.json({ ok: true, searchId: search.id, scanned: result.scanned, total, kept: kept.length, added });
  },
);
