import type { SupabaseClient } from "@supabase/supabase-js";
import { detectAts, fetchJobsFromAts, isLimitedProvider, providerLabel } from "./ats";
import type { Company } from "./types";

export type SyncResult = {
  company: string;
  jobs?: number;
  detected?: string;
  geocoded?: boolean;
  note?: string;
  error?: string;
};

/**
 * Connects one company to its job board (if it isn't yet) and stores its
 * current openings. Records the outcome on the company row so the UI can show it.
 */
export async function syncCompany(db: SupabaseClient, c: Company, r: SyncResult = { company: c.name }) {
  const setStatus = (discovery_status: Company["discovery_status"], discovery_note: string | null) =>
    db.from("companies").update({ discovery_status, discovery_note }).eq("id", c.id);

  try {
    if (c.ats_provider === "manual" && c.website) {
      const found = await detectAts(c.website).catch(() => null);
      if (found) {
        await db.from("companies").update({ ats_provider: found.provider, ats_slug: found.slug }).eq("id", c.id);
        c.ats_provider = found.provider;
        c.ats_slug = found.slug;
        r.detected = `${providerLabel(found.provider)} (${found.slug})`;
      }
    }
    if (c.ats_provider === "manual") {
      r.note = c.website
        ? "No recognized job board was found on the careers site."
        : "No careers site known yet.";
      await setStatus("no_board", r.note);
      return r;
    }

    const jobs = await fetchJobsFromAts(c);
    const now = new Date().toISOString();
    if (jobs.length) {
      const { error } = await db
        .from("jobs")
        .upsert(
          jobs.map((j) => ({ ...j, company_id: c.id, synced_at: now })),
          { onConflict: "company_id,external_id" }
        );
      if (error) throw error;
    }
    // Anything not seen in this run is no longer posted.
    const { error: delErr } = await db.from("jobs").delete().eq("company_id", c.id).lt("synced_at", now);
    if (delErr) throw delErr;
    r.jobs = jobs.length;
    const label = providerLabel(c.ats_provider);
    const note =
      jobs.length > 0
        ? null
        : isLimitedProvider(c.ats_provider)
          ? `Uses ${label}, whose job list loads in the browser and couldn't be read automatically.`
          : `Uses ${label}; no open roles were found${c.location_filter ? ` in ${c.location_filter}` : ""}.`;
    await setStatus("connected", note);
    if (note) r.note = note;
  } catch (e) {
    r.error = (e as Error).message;
    await setStatus("error", r.error);
  }
  return r;
}
