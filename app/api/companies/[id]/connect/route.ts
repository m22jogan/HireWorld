import { after, NextResponse } from "next/server";
import { cleanUrl } from "@/lib/companyInput";
import { adminClient } from "@/lib/supabase";
import { syncCompany } from "@/lib/sync";
import type { Company } from "@/lib/types";

export const maxDuration = 60;

/**
 * POST { website } — supply a careers page for a company that isn't connected
 * to a job board yet, and retry discovery. Connected companies can't be changed
 * from here.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = adminClient();
  if (!db) return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  const website = cleanUrl(body.website);
  if (!website) return NextResponse.json({ error: "Please enter a valid careers page URL." }, { status: 400 });

  const { data: company } = await db.from("companies").select("*").eq("id", id).maybeSingle();
  if (!company) return NextResponse.json({ error: "Company not found" }, { status: 404 });
  if (company.ats_provider !== "manual") {
    return NextResponse.json({ error: "This company is already connected to a job board." }, { status: 409 });
  }
  if (company.discovery_status === "pending") {
    return NextResponse.json({ error: "Already searching. Hang tight." }, { status: 409 });
  }

  const { data, error } = await db
    .from("companies")
    .update({ website, discovery_status: "pending", discovery_note: null })
    .eq("id", id)
    .select("*")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  after(() => syncCompany(db, data as Company).then((r) => console.log("[connect]", JSON.stringify(r))));
  return NextResponse.json(data, { status: 202 });
}
