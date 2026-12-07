import { boardUrlFor, fetchJobsFromAts, providerLabel } from "./ats";
import { SEED_COMPANIES } from "./seed";
import { readClient } from "./supabase";
import type { Company, Job } from "./types";

/** Adds display-only fields the browser can't compute itself. */
function decorate(c: Company): Company {
  const connected = c.ats_provider !== "manual";
  return {
    ...c,
    ats_label: connected ? providerLabel(c.ats_provider) : null,
    board_url: connected ? boardUrlFor(c.ats_provider, c.ats_slug) : null,
  };
}

export async function listCompanies(): Promise<Company[]> {
  const db = readClient();
  if (!db) return SEED_COMPANIES.map(decorate);

  const { data, error } = await db
    .from("companies_with_job_counts")
    .select("*")
    .order("name");
  if (error) throw error;
  return (data as Company[]).map(decorate);
}

export async function getCompany(id: string): Promise<Company | null> {
  const db = readClient();
  if (!db) {
    const c = SEED_COMPANIES.find((c) => c.id === id);
    return c ? decorate(c) : null;
  }
  const { data, error } = await db.from("companies").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? decorate(data as Company) : null;
}

/**
 * Jobs for one company. Prefers listings already synced into Supabase; if none
 * are stored yet, falls back to a live (cached) call to the company's job board.
 */
export async function listJobs(companyId: string): Promise<{ company: Company; jobs: Job[]; source: "db" | "live" } | null> {
  const company = await getCompany(companyId);
  if (!company) return null;

  const db = readClient();
  if (db) {
    const { data, error } = await db
      .from("jobs")
      .select("*")
      .eq("company_id", companyId)
      .order("posted_at", { ascending: false, nullsFirst: false });
    if (error) throw error;
    if (data.length > 0) return { company, jobs: data as Job[], source: "db" };
  }

  let fetched;
  try {
    fetched = await fetchJobsFromAts(company);
  } catch (e) {
    throw new Error(`Couldn't reach ${company.name}'s job board right now (${(e as Error).message}).`);
  }
  const jobs: Job[] = fetched.map((j) => ({ ...j, id: j.external_id, company_id: company.id }));
  return { company, jobs, source: "live" };
}
