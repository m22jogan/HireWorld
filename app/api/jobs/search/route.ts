import { NextResponse } from "next/server";
import { readClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * GET /api/jobs/search?q=nurse&remote=1
 * Which companies have stored openings whose title matches, and how many.
 * Returns { [companyId]: count }.
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 100);
  const remote = searchParams.get("remote") === "1";
  const db = readClient();
  if (!db || (q.length < 2 && !remote)) return NextResponse.json({});

  let query = db.from("jobs").select("company_id").limit(5000);
  if (q.length >= 2) query = query.ilike("title", `%${q.replace(/[%_\\]/g, "\\$&")}%`);
  if (remote) query = query.eq("remote", true);
  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const counts: Record<string, number> = {};
  for (const r of data) counts[r.company_id] = (counts[r.company_id] ?? 0) + 1;
  return NextResponse.json(counts);
}
