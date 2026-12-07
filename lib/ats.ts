import { safeFetchText } from "./net";
import type { AtsProvider, Job } from "./types";

// Normalised job shape returned by every connector (no DB ids yet).
export type FetchedJob = Omit<Job, "id" | "company_id">;

const REMOTE_RE = /\bremote\b/i;
const UA = "Mozilla/5.0 (compatible; HireWorld/0.1; job map)";

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15_000),
    ...(init?.cache ? {} : { next: { revalidate: 3600 } }), // cache live GETs for an hour
    ...init,
    headers: { Accept: "application/json", "User-Agent": UA, ...init?.headers },
  });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json() as Promise<T>;
}

// https://developers.greenhouse.io/job-board.html
async function greenhouse(slug: string): Promise<FetchedJob[]> {
  type R = {
    jobs: {
      id: number;
      title: string;
      absolute_url: string;
      updated_at?: string;
      first_published?: string;
      location?: { name?: string };
      departments?: { name: string }[];
    }[];
  };
  const data = await getJson<R>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`
  );
  return data.jobs.map((j) => ({
    external_id: String(j.id),
    title: j.title,
    department: j.departments?.[0]?.name ?? null,
    location: j.location?.name ?? null,
    remote: REMOTE_RE.test(j.location?.name ?? ""),
    url: j.absolute_url,
    posted_at: j.first_published ?? j.updated_at ?? null,
  }));
}

// https://github.com/lever/postings-api
async function lever(slug: string): Promise<FetchedJob[]> {
  type R = {
    id: string;
    text: string;
    hostedUrl: string;
    createdAt?: number;
    workplaceType?: string;
    categories?: { location?: string; team?: string; department?: string };
  }[];
  const data = await getJson<R>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`
  );
  return data.map((j) => ({
    external_id: j.id,
    title: j.text,
    department: j.categories?.department ?? j.categories?.team ?? null,
    location: j.categories?.location ?? null,
    remote:
      j.workplaceType === "remote" || REMOTE_RE.test(j.categories?.location ?? ""),
    url: j.hostedUrl,
    posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
  }));
}

// https://developers.ashbyhq.com/docs/public-job-posting-api
async function ashby(slug: string): Promise<FetchedJob[]> {
  type R = {
    jobs: {
      id: string;
      title: string;
      jobUrl: string;
      department?: string;
      location?: string;
      isRemote?: boolean;
      publishedAt?: string;
      isListed?: boolean;
    }[];
  };
  const data = await getJson<R>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`
  );
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => ({
      external_id: j.id,
      title: j.title,
      department: j.department ?? null,
      location: j.location ?? null,
      remote: Boolean(j.isRemote) || REMOTE_RE.test(j.location ?? ""),
      url: j.jobUrl,
      posted_at: j.publishedAt ?? null,
    }));
}

// Workday career sites (<tenant>.wdN.myworkdayjobs.com/<Site>) expose the JSON
// endpoint their own search page uses. Slug format: "<tenant>.<wdN>/<Site>".
const WORKDAY_PAGE = 20; // Workday's max page size
const WORKDAY_MAX = 1000; // safety cap per company

function workdayPostedOn(text?: string): string | null {
  if (!text) return null;
  const now = Date.now();
  if (/today/i.test(text)) return new Date(now).toISOString();
  if (/yesterday/i.test(text)) return new Date(now - 864e5).toISOString();
  const m = text.match(/(\d+)\+?\s+days?/i);
  return m ? new Date(now - Number(m[1]) * 864e5).toISOString() : null;
}

async function workday(slug: string, searchText: string | null): Promise<FetchedJob[]> {
  const m = slug.match(/^([\w-]+)\.(wd\d+)\/([\w-]+)$/);
  if (!m) throw new Error(`Bad Workday slug "${slug}" (expected tenant.wdN/Site)`);
  const [, tenant, wd, site] = m;
  const host = `${tenant}.${wd}.myworkdayjobs.com`;
  const api = `https://${host}/wday/cxs/${tenant}/${site}/jobs`;

  type R = {
    total?: number;
    jobPostings?: {
      title: string;
      externalPath: string;
      locationsText?: string;
      postedOn?: string;
      bulletFields?: string[];
    }[];
  };

  async function run(search: string) {
    const out: NonNullable<R["jobPostings"]> = [];
    let total = Infinity;
    for (let offset = 0; offset < Math.min(total, WORKDAY_MAX); offset += WORKDAY_PAGE) {
      const page = await getJson<R>(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ appliedFacets: {}, limit: WORKDAY_PAGE, offset, searchText: search }),
        cache: "no-store",
      });
      if (offset === 0) total = page.total ?? 0;
      const posts = page.jobPostings ?? [];
      out.push(...posts);
      if (posts.length < WORKDAY_PAGE) break;
    }
    return out;
  }

  // Searching by location keyword keeps big employers' result sets small;
  // fall back to the full list if the keyword search finds nothing.
  let posts = searchText ? await run(searchText) : [];
  if (posts.length === 0) posts = await run("");

  return posts.map((p) => ({
    external_id: p.bulletFields?.[0] ?? p.externalPath,
    title: p.title,
    department: null,
    location: p.locationsText ?? null,
    remote: REMOTE_RE.test(p.locationsText ?? ""),
    url: `https://${host}/en-US/${site}${p.externalPath}`,
    posted_at: workdayPostedOn(p.postedOn),
  }));
}

/** Keep jobs whose location mentions `filter` (plus multi-location/remote ones). */
function applyLocationFilter(jobs: FetchedJob[], filter: string | null): FetchedJob[] {
  if (!filter) return jobs;
  const f = filter.toLowerCase();
  return jobs.filter(
    (j) => !j.location || j.location.toLowerCase().includes(f) || /\d+\s+locations/i.test(j.location)
  );
}

export async function fetchJobsFromAts(
  provider: AtsProvider,
  slug: string | null,
  locationFilter: string | null = null
): Promise<FetchedJob[]> {
  if (!slug || provider === "manual") return [];
  let jobs: FetchedJob[];
  switch (provider) {
    case "greenhouse": jobs = await greenhouse(slug); break;
    case "lever": jobs = await lever(slug); break;
    case "ashby": jobs = await ashby(slug); break;
    case "workday": jobs = await workday(slug, locationFilter); break;
  }
  // De-duplicate on external_id (boards occasionally repeat postings).
  const seen = new Set<string>();
  return applyLocationFilter(jobs, locationFilter).filter(
    (j) => !seen.has(j.external_id) && seen.add(j.external_id)
  );
}

type Board = { provider: Exclude<AtsProvider, "manual">; slug: string };

/** Finds a supported job-board link in a page's HTML (or its final URL). */
export function findBoardInHtml(html: string): Board | null {
  const wd = html.match(/([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/);
  if (wd && !["wday", "job"].includes(wd[3])) return { provider: "workday", slug: `${wd[1]}.${wd[2]}/${wd[3]}` };

  const gh = html.match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=)?([A-Za-z0-9_-]+)/);
  if (gh && gh[1] !== "embed") return { provider: "greenhouse", slug: gh[1] };

  const lv = html.match(/jobs\.lever\.co\/([A-Za-z0-9_-]+)/);
  if (lv) return { provider: "lever", slug: lv[1] };

  const ab = html.match(/jobs\.ashbyhq\.com\/([A-Za-z0-9_.-]+)/);
  if (ab) return { provider: "ashby", slug: ab[1] };

  return null;
}

/**
 * Looks for a supported job board starting from a company's website or careers
 * page: the page itself, then the usual /careers and /jobs paths and
 * careers./jobs. subdomains. Returns the board and the page it was found on.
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
