import { NextResponse } from "next/server";
import { detectAts, fetchJobsFromAts } from "@/lib/ats";
import { geocode, sleep } from "@/lib/geocode";
import { adminClient } from "@/lib/supabase";
import type { Company } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Result = { company: string; jobs?: number; detected?: string; geocoded?: boolean; note?: string; error?: string };

/**
 * For every company:
 *  1. geocodes the address if it has no coordinates yet,
 *  2. if it isn't connected to a job board ("manual"), looks for one on its careers page,
 *  3. pulls current openings and stores them, removing roles that were taken down.
 * Runs daily via Vercel Cron (vercel.json). To run it by hand, open Vercel ->
 * Settings -> Cron Jobs -> Run, or:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/sync
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = adminClient();
  if (!db) {
    return NextResponse.json({ error: "Supabase service role key is not configured" }, { status: 500 });
  }

  const { data, error } = await db.from("companies").select("*");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const companies = data as Company[];
  const results = new Map<string, Result>(companies.map((c) => [c.id, { company: c.name }]));

  // 1. Geocode sequentially (Nominatim allows 1 request/second).
  for (const c of companies.filter((c) => (c.lat == null || c.lng == null) && c.address)) {
    const hit = await geocode(c.address!).catch(() => null);
    if (hit) {
      await db.from("companies").update(hit).eq("id", c.id);
      Object.assign(c, hit);
    }
    results.get(c.id)!.geocoded = Boolean(hit);
    await sleep(1100);
  }

  // 2 + 3. Detect boards and sync jobs, all companies in parallel.
  await Promise.all(
    companies.map(async (c) => {
      const r = results.get(c.id)!;
      try {
        if (c.ats_provider === "manual" && c.website) {
          const found = await detectAts(c.website).catch(() => null);
          if (found) {
            await db.from("companies").update({ ats_provider: found.provider, ats_slug: found.slug }).eq("id", c.id);
            c.ats_provider = found.provider;
            c.ats_slug = found.slug;
            r.detected = `${found.provider}:${found.slug}`;
          }
        }
        if (c.ats_provider === "manual") {
          r.note = "No supported job board found. Set ats_provider/ats_slug by hand to connect it.";
          return;
        }

        const jobs = await fetchJobsFromAts(c.ats_provider, c.ats_slug, c.location_filter);
        const now = new Date().toISOString();
        if (jobs.length) {
          const { error: upErr } = await db
            .from("jobs")
            .upsert(
              jobs.map((j) => ({ ...j, company_id: c.id, synced_at: now })),
              { onConflict: "company_id,external_id" }
            );
          if (upErr) throw upErr;
        }
        // Anything not seen in this run is no longer posted.
        const { error: delErr } = await db.from("jobs").delete().eq("company_id", c.id).lt("synced_at", now);
        if (delErr) throw delErr;
        r.jobs = jobs.length;
      } catch (e) {
        r.error = (e as Error).message;
      }
    })
  );

  // Shows up in Vercel -> Logs so you can see what each company did.
  console.log("[sync]", JSON.stringify([...results.values()]));

  return NextResponse.json({ syncedAt: new Date().toISOString(), results: [...results.values()] });
}
