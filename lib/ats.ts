import type { AtsProvider, Job } from "./types";

// Normalised job shape returned by every connector (no DB ids yet).
export type FetchedJob = Omit<Job, "id" | "company_id">;

const REMOTE_RE = /\bremote\b/i;

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    next: { revalidate: 3600 }, // cache live lookups for an hour
  });
  if (!res.ok) throw new Error(`${url} responded ${res.status}`);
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

export async function fetchJobsFromAts(
  provider: AtsProvider,
  slug: string | null
): Promise<FetchedJob[]> {
  if (!slug || provider === "manual") return [];
  switch (provider) {
    case "greenhouse":
      return greenhouse(slug);
    case "lever":
      return lever(slug);
    case "ashby":
      return ashby(slug);
  }
}
