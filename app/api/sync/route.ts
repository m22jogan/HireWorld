import { NextResponse } from "next/server";
import { geocode, refreshGooglePlace, sleep } from "@/lib/geocode";
import { adminClient } from "@/lib/supabase";
import { syncCompany, type SyncResult } from "@/lib/sync";
import type { Company } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * For every company: geocode it if it has no coordinates, find its job board
 * if it isn't connected, then store its current openings.
 * Runs daily via Vercel Cron (vercel.json). To run it by hand: Vercel ->
 * Settings -> Cron Jobs -> Run, or
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/sync
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const started = Date.now();
  const db = adminClient();
  if (!db) {
    return NextResponse.json({ error: "Supabase service role key is not configured" }, { status: 500 });
  }

  const { data, error } = await db.from("companies").select("*");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const companies = data as Company[];
  const results = new Map<string, SyncResult>(companies.map((c) => [c.id, { company: c.name }]));

  // Geocode sequentially (Nominatim allows 1 request/second).
  for (const c of companies.filter((c) => (c.lat == null || c.lng == null) && c.address)) {
    const hit = await geocode(c.address!).catch(() => null);
    if (hit) {
      await db.from("companies").update({ ...hit, coords_source: "osm", coords_updated_at: new Date().toISOString() }).eq("id", c.id);
      Object.assign(c, hit);
    }
    results.get(c.id)!.geocoded = Boolean(hit);
    await sleep(1100);
  }

  // Google's terms let us keep a place's coordinates for at most 30 days.
  // Refresh them from Google (server key) or, failing that, from OpenStreetMap.
  const stale = Date.now() - 25 * 864e5;
  for (const c of companies.filter(
    (c) => c.coords_source === "google" && (!c.coords_updated_at || Date.parse(c.coords_updated_at) < stale)
  )) {
    let update: Partial<Company> | null = null;
    const g = c.google_place_id ? await refreshGooglePlace(c.google_place_id).catch(() => null) : null;
    if (g) {
      update = { lat: g.lat, lng: g.lng, address: g.address ?? c.address, coords_source: "google" };
    } else {
      const o = c.address ? await geocode(c.address).catch(() => null) : null;
      await sleep(1100);
      // Without a fresh location, drop Google's copy; the pin returns once geocoded.
      update = o ? { ...o, coords_source: "osm" } : { lat: null, lng: null, coords_source: null };
    }
    await db.from("companies").update({ ...update, coords_updated_at: new Date().toISOString() }).eq("id", c.id);
    results.get(c.id)!.note = `Location refreshed (${update.coords_source ?? "removed"})`;
  }

  // Workday rate-limits each data center (wd1, wd5, ...) per caller, so boards
  // on the same data center go one at a time, while the data centers and all
  // other providers run in parallel. Workday reads are slow (~2s a page), so
  // stop starting new ones near the time limit; boards that missed today's run
  // (or failed last time) go first tomorrow, and keep yesterday's jobs meanwhile.
  const deadline = started + 200_000;
  const shard = (c: Company) => (c.ats_provider === "workday" ? c.ats_slug?.match(/\.(wd\d+)\//)?.[1] ?? "wd" : null);
  const shards = new Map<string, Company[]>();
  for (const c of companies) {
    const k = shard(c);
    if (k) shards.set(k, [...(shards.get(k) ?? []), c]);
  }
  const behind = (c: Company) => (c.discovery_status === "connected" && !c.discovery_note ? 1 : 0);
  await Promise.all([
    ...[...shards.values()].map(async (group) => {
      group.sort(() => Math.random() - 0.5).sort((a, b) => behind(a) - behind(b));
      for (const c of group) {
        if (Date.now() > deadline) {
          results.get(c.id)!.note = "Skipped this run (Workday time budget); goes first next time.";
          await db.from("companies").update({ discovery_note: "Waiting for the next daily sync." }).eq("id", c.id);
          continue;
        }
        const r = await syncCompany(db, c, results.get(c.id)!);
        // Still rate-limited after retries: let this data center cool down.
        if (r.error?.includes("429")) await new Promise((res) => setTimeout(res, 30_000));
      }
    }),
    ...companies.filter((c) => !shard(c)).map((c) => syncCompany(db, c, results.get(c.id)!)),
  ]);

  // Shows up in Vercel -> Logs so you can see what each company did.
  console.log("[sync]", JSON.stringify([...results.values()]));

  return NextResponse.json({ syncedAt: new Date().toISOString(), results: [...results.values()] });
}
