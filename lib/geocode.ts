// Free geocoding via OpenStreetMap Nominatim. Usage policy: max 1 request/sec
// and an identifying User-Agent. https://operations.osmfoundation.org/policies/nominatim/
const NOMINATIM = "https://nominatim.openstreetmap.org";
const HEADERS = { "User-Agent": "HireWorld/0.1 (job map)" };

export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const url = `${NOMINATIM}/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(address)}`;
  const res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const [hit] = (await res.json()) as { lat: string; lon: string }[];
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

export interface PlaceLookup {
  name: string | null;
  address: string | null;
  website: string | null;
  category: string | null;
}

/** What's at this spot? Returns the business name/website if OSM knows one. */
export async function reverseGeocode(lat: number, lng: number): Promise<PlaceLookup> {
  const url = `${NOMINATIM}/reverse?format=jsonv2&zoom=18&addressdetails=1&extratags=1&lat=${lat}&lon=${lng}`;
  const res = await fetch(url, { headers: HEADERS, next: { revalidate: 86400 }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return { name: null, address: null, website: null, category: null };
  type R = {
    name?: string;
    category?: string;
    type?: string;
    address?: Record<string, string>;
    extratags?: Record<string, string>;
  };
  const d = (await res.json()) as R;
  const a = d.address ?? {};
  const city = a.city ?? a.town ?? a.village ?? a.hamlet ?? a.suburb;
  const state = a["ISO3166-2-lvl4"]?.split("-")[1] ?? a.state;
  const street = [a.house_number, a.road].filter(Boolean).join(" ");
  const tail = [state, a.postcode].filter(Boolean).join(" ");
  const address = [street, city, tail].filter(Boolean).join(", ") || null;
  const website = d.extratags?.website ?? d.extratags?.["contact:website"] ?? null;
  // Only treat named places that look like businesses/organisations as a company name.
  const named = d.name && !["highway", "place", "boundary", "landuse", "natural", "waterway"].includes(d.category ?? "");
  return {
    name: named ? d.name! : null,
    address,
    website,
    category: d.type ? d.type.replace(/_/g, " ") : null,
  };
}

/**
 * Re-reads a Google place's location and address (Places API (New), server
 * side). Needs GOOGLE_MAPS_SERVER_KEY; returns null without it.
 */
export async function refreshGooglePlace(
  placeId: string
): Promise<{ lat: number; lng: number; address: string | null } | null> {
  const key = process.env.GOOGLE_MAPS_SERVER_KEY;
  if (!key) return null;
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "location,formattedAddress" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google Places responded ${res.status}`);
  const d = (await res.json()) as { location?: { latitude: number; longitude: number }; formattedAddress?: string };
  if (!d.location) return null;
  return {
    lat: d.location.latitude,
    lng: d.location.longitude,
    address: d.formattedAddress?.replace(/, USA$/, "") ?? null,
  };
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
