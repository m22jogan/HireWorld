import { NextResponse } from "next/server";
import { reverseGeocode } from "@/lib/geocode";

/** GET /api/lookup?lat=..&lng=.. — what business (if any) is at this spot. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Invalid coordinates" }, { status: 400 });
  }
  // Round to ~10 m so nearby clicks share the cached lookup.
  const r = (n: number) => Math.round(n * 1e4) / 1e4;
  try {
    return NextResponse.json(await reverseGeocode(r(lat), r(lng)));
  } catch {
    return NextResponse.json({ name: null, address: null, website: null, category: null });
  }
}
