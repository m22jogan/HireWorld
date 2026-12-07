// Free geocoding via OpenStreetMap Nominatim. Usage policy: max 1 request/sec
// and an identifying User-Agent. https://operations.osmfoundation.org/policies/nominatim/
export async function geocode(address: string): Promise<{ lat: number; lng: number } | null> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(address)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "HireWorld/0.1 (job map)" },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const [hit] = (await res.json()) as { lat: string; lon: string }[];
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon) } : null;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
