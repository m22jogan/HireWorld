import { safeFetchText } from "../net";
import type { AtsProvider } from "../types";
import { CONNECTOR_BY_ID, CONNECTORS, runConnector } from "./providers";
import type { FetchedJob } from "./util";

export type { FetchedJob } from "./util";
export { CONNECTORS } from "./providers";

export const providerLabel = (id: string) => CONNECTOR_BY_ID.get(id)?.label ?? id;
export const isLimitedProvider = (id: string) => Boolean(CONNECTOR_BY_ID.get(id)?.limited);
export const boardUrlFor = (id: string, slug: string | null) => {
  const c = CONNECTOR_BY_ID.get(id);
  return c && slug ? c.boardUrl(slug) : null;
};

/** Keep jobs whose location mentions `filter` (plus jobs without a location / multi-location ones). */
function applyLocationFilter(jobs: FetchedJob[], filter: string | null): FetchedJob[] {
  if (!filter) return jobs;
  const f = filter.toLowerCase();
  return jobs.filter(
    (j) => !j.location || j.location.toLowerCase().includes(f) || /\d+\s+locations/i.test(j.location)
  );
}

export async function fetchJobsFromAts(company: {
  ats_provider: AtsProvider;
  ats_slug: string | null;
  location_filter: string | null;
  website?: string | null;
}): Promise<FetchedJob[]> {
  const c = CONNECTOR_BY_ID.get(company.ats_provider);
  if (!c || !company.ats_slug) return [];
  const jobs = await runConnector(c, company.ats_slug, {
    locationFilter: company.location_filter,
    website: company.website ?? null,
  });
  // De-duplicate on external_id (boards occasionally repeat postings).
  const seen = new Set<string>();
  return applyLocationFilter(jobs, company.location_filter).filter(
    (j) => j.title && j.url && !seen.has(j.external_id) && seen.add(j.external_id)
  );
}

type Board = { provider: string; slug: string };

/** Finds a supported job-board link in a page's HTML (or its final URL). */
export function findBoardInHtml(html: string): Board | null {
  for (const c of CONNECTORS) {
    const slug = c.detect(html);
    if (slug) return { provider: c.id, slug };
  }
  return null;
}

/**
 * Looks for a job board starting from a company's website or careers page:
 * the page itself, then the usual /careers and /jobs paths and careers./jobs.
 * subdomains. Returns the board and the page it was found on.
 */
export async function detectAts(website: string): Promise<(Board & { page: string }) | null> {
  const start = new URL(website);
  const root = start.hostname.replace(/^(www|careers|jobs)\./, "");
  const candidates = [
    start.toString(),
    `${start.origin}/careers`,
    `${start.origin}/jobs`,
    `https://careers.${root}`,
    `https://jobs.${root}`,
  ].filter((u, i, a) => a.indexOf(u) === i);

  for (const candidate of candidates) {
    try {
      const { url, ok, text } = await safeFetchText(candidate, { timeoutMs: 8_000 });
      const board = findBoardInHtml(`${url}\n${ok ? text : ""}`);
      if (board) return { ...board, page: ok ? url : candidate };
    } catch {
      // unreachable candidate: try the next one
    }
  }
  return null;
}
