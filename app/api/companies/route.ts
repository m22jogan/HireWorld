import { after, NextResponse } from "next/server";
import { cleanText, cleanUrl, slugify } from "@/lib/companyInput";
import { listCompanies } from "@/lib/data";
import { adminClient } from "@/lib/supabase";
import { syncCompany } from "@/lib/sync";
import type { Company } from "@/lib/types";

// Always read fresh counts from the database (the query is cheap).
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_USER_ADDS_PER_HOUR = 30;

export async function GET() {
  try {
    return NextResponse.json(await listCompanies());
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}

/**
 * Add a company from the map. Body: { name, lat, lng, address?, website?, industry? }.
 * Saves it immediately, then (in the background) looks for its job board and
 * pulls openings. Poll GET /api/companies/:id for discovery_status.
 */
export async function POST(req: Request) {
  const db = adminClient();
  if (!db) {
    return NextResponse.json({ error: "Adding companies needs Supabase to be configured." }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  // Honeypot field: real users never see or fill it.
  if (body.company_url_confirm) return NextResponse.json({ error: "Rejected" }, { status: 400 });

  const name = cleanText(body.name, 120);
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const address = cleanText(body.address, 200);
  const industry = cleanText(body.industry, 60);
  const website = body.website ? cleanUrl(body.website) : null;
  const placeId =
    typeof body.google_place_id === "string" && /^[A-Za-z0-9_-]{10,300}$/.test(body.google_place_id)
      ? body.google_place_id
      : null;

  if (!name || name.length < 2) return NextResponse.json({ error: "Please enter the company name." }, { status: 400 });
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Invalid map location." }, { status: 400 });
  }
  if (body.website && !website) {
    return NextResponse.json({ error: "That website doesn't look like a valid URL." }, { status: 400 });
  }

  // Duplicate checks: same Google place, or same name within ~1 km.
  if (placeId) {
    const { data: same } = await db.from("companies").select("id, name").eq("google_place_id", placeId).limit(1);
    if (same?.length) {
      return NextResponse.json({ error: `${same[0].name} is already on the map.`, id: same[0].id }, { status: 409 });
    }
  }
  const { data: dupes } = await db
    .from("companies")
    .select("id, name")
    .ilike("name", name.replace(/[%_\\]/g, "\\$&"))
    .gte("lat", lat - 0.01).lte("lat", lat + 0.01)
    .gte("lng", lng - 0.013).lte("lng", lng + 0.013)
    .limit(1);
  if (dupes?.length) {
    return NextResponse.json({ error: `${dupes[0].name} is already on the map.`, id: dupes[0].id }, { status: 409 });
  }

  // Simple global rate limit on map submissions.
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db
    .from("companies")
    .select("id", { count: "exact", head: true })
    .eq("source", "user")
    .gte("created_at", hourAgo);
  if ((count ?? 0) >= MAX_USER_ADDS_PER_HOUR) {
    return NextResponse.json({ error: "Lots of companies were just added. Please try again later." }, { status: 429 });
  }

  const row = {
    id: slugify(name),
    name,
    lat,
    lng,
    address,
    industry,
    website,
    ats_provider: "manual",
    source: "user",
    discovery_status: "pending",
    google_place_id: placeId,
    coords_source: placeId ? "google" : "user",
    coords_updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from("companies").insert(row).select("*").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Find the job board and pull openings after responding.
  after(() => syncCompany(db, data as Company).then((r) => console.log("[add]", JSON.stringify(r))));

  return NextResponse.json(data, { status: 201 });
}
