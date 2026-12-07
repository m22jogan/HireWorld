import { NextResponse } from "next/server";
import { fetchJobsFromAts } from "@/lib/ats";
import { adminClient } from "@/lib/supabase";
import type { Company } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Pulls current openings from every company's public job board and stores them
 * in Supabase. Roles that disappeared from a board are removed.
 * Triggered daily by Vercel Cron (see vercel.json) or manually:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/sync
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const db = adminClient();
  if (!db) {
    return NextResponse.json({ error: "Supabase service role is not configured" }, { status: 500 });
  }

  const { data: companies, error } = await db
    .from("companies")
    .select("id, name, ats_provider, ats_slug")
    .neq("ats_provider", "manual");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const results = await Promise.all(
    (companies as Pick<Company, "id" | "name" | "ats_provider" | "ats_slug">[]).map(async (c) => {
      try {
        const jobs = await fetchJobsFromAts(c.ats_provider, c.ats_slug);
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
        const { error: delErr } = await db
          .from("jobs")
          .delete()
          .eq("company_id", c.id)
          .lt("synced_at", now);
        if (delErr) throw delErr;
        return { company: c.name, jobs: jobs.length };
      } catch (e) {
        return { company: c.name, error: (e as Error).message };
      }
    })
  );

  return NextResponse.json({ syncedAt: new Date().toISOString(), results });
}
