/**
 * Business types offered in the finder. `paths` match the start of the
 * directory's category hierarchy, e.g. "services_and_business>home_service".
 */
export const GROUPS = [
  { id: "home", label: "Home and trades", paths: ["services_and_business>home_service", "services_and_business>building_or_construction_service", "services_and_business>housing_or_property_service", "services_and_business>environmental_or_ecological_service"] },
  { id: "food", label: "Restaurants and cafés", paths: ["food_and_drink"] },
  { id: "beauty", label: "Beauty and wellness", paths: ["lifestyle_services>personal_or_beauty_service", "lifestyle_services>wellness_service"] },
  { id: "auto", label: "Auto repair and care", paths: ["travel_and_transportation>vehicle_service"] },
  { id: "health", label: "Clinics and dentists", paths: ["health_care>outpatient_care_facility", "health_care>medical_service"] },
  { id: "shops", label: "Shops", paths: ["shopping>specialty_store", "shopping>fashion_and_apparel_store", "shopping>food_and_beverage_store", "shopping>second_hand_store", "shopping>market"] },
  { id: "professional", label: "Legal, finance and office", paths: ["services_and_business>legal_service", "services_and_business>financial_service", "services_and_business>professional_service", "services_and_business>real_estate_service"] },
  { id: "fitness", label: "Gyms and studios", paths: ["sports_and_recreation>sport_or_fitness_facility", "sports_and_recreation>sport_or_recreation_club"] },
  { id: "pets", label: "Pet services", paths: ["lifestyle_services>animal_or_pet_service"] },
  { id: "events", label: "Events and venues", paths: ["services_and_business>event_or_party_service", "arts_and_entertainment>event_venue"] },
  { id: "lodging", label: "Places to stay", paths: ["lodging"] },
] as const;

export type GroupId = (typeof GROUPS)[number]["id"];

export function matchesGroups(hierarchy: string[], groups: readonly string[]) {
  const path = hierarchy.join(">");
  return GROUPS.some(
    (g) =>
      groups.includes(g.id) &&
      g.paths.some((p) => path === p || path.startsWith(p + ">")),
  );
}

export function humanCategory(value: string | null | undefined) {
  if (!value) return null;
  const s = value.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}
