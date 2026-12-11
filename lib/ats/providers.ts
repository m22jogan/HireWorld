// One entry per applicant-tracking system (ATS). Each entry says how to
// recognise the ATS from a careers page, and how to read its open jobs:
//  - `api`: the vendor's public JSON feed (best: structured, complete), and/or
//  - `pages` + `jobLink`: read the public listing page (JSON-LD, feeds, links).
// `limited: true` marks vendors whose listings are usually rendered by
// JavaScript, so reading them may find nothing; the company still gets a
// careers link.
import { jobsFromJsonLd, scrapeListing } from "./generic";
import {
  getJson, getText, joinLoc, paginate, postJson, REMOTE_RE, toIso,
  type FetchContext, type FetchedJob,
} from "./util";

export interface Connector {
  id: string;
  label: string;
  /** Returns the board's slug if `html` (a careers page + its URL) links to this ATS. */
  detect: (html: string) => string | null;
  /** Public careers page for the board (shown to users; default scrape target). */
  boardUrl: (slug: string) => string;
  api?: (slug: string, ctx: FetchContext) => Promise<FetchedJob[]>;
  pages?: (slug: string) => string[];
  jobLink?: (slug: string) => RegExp;
  limited?: boolean;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const match = (re: RegExp, pick: (m: RegExpMatchArray) => string | null = (m) => m[1]) =>
  (html: string) => {
    for (const m of html.matchAll(new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g"))) {
      const slug = pick(m);
      if (slug) return slug;
    }
    return null;
  };
const RESERVED = new Set(["api", "www", "app", "embed", "static", "assets", "cdn", "help", "support", "jobs", "careers", "login", "j", "widget", "js"]);
const notReserved = (s: string | undefined) => (s && !RESERVED.has(s.toLowerCase()) ? s : null);
const pages = (base: string, param: string, n: number, start = 1) =>
  Array.from({ length: n }, (_, i) => `${base}${base.includes("?") ? "&" : "?"}${param}=${i + start}`);

// ---------------------------------------------------------------------------
// Workday: <tenant>.wdN.myworkdayjobs.com/<Site>  (slug "tenant.wdN/Site")
// ---------------------------------------------------------------------------
function workdayPostedOn(text?: string): string | null {
  if (!text) return null;
  const now = Date.now();
  if (/today/i.test(text)) return new Date(now).toISOString();
  if (/yesterday/i.test(text)) return new Date(now - 864e5).toISOString();
  const m = text.match(/(\d+)\+?\s+days?/i);
  return m ? new Date(now - Number(m[1]) * 864e5).toISOString() : null;
}

const workday: Connector = {
  id: "workday",
  label: "Workday",
  detect: match(
    /([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/,
    (m) => (["wday", "job", "jobs"].includes(m[3]) ? null : `${m[1]}.${m[2]}/${m[3]}`)
  ),
  boardUrl: (slug) => {
    const [host, site] = slug.split("/");
    return `https://${host}.myworkdayjobs.com/${site}`;
  },
  api: async (slug, { locationFilter }) => {
    const m = slug.match(/^([\w-]+)\.(wd\d+)\/([\w-]+)$/);
    if (!m) throw new Error(`Bad Workday slug "${slug}" (expected tenant.wdN/Site)`);
    const [, tenant, wd, site] = m;
    const host = `${tenant}.${wd}.myworkdayjobs.com`;
    type R = { total?: number; jobPostings?: { title: string; externalPath: string; locationsText?: string; postedOn?: string; bulletFields?: string[] }[] };
    // Workday serves 20 per request and rate-limits, so cap how many we read.
    const cap = locationFilter ? 1000 : 200;
    const run = (searchText: string) => {
      let total = Infinity;
      return paginate(async (p) => {
        if (p * 20 >= Math.min(total, cap)) return [];
        const r = await postJson<R>(`https://${host}/wday/cxs/${tenant}/${site}/jobs`, { appliedFacets: {}, limit: 20, offset: p * 20, searchText });
        if (p === 0) total = r.total ?? 0;
        return r.jobPostings ?? [];
      });
    };
    // A location keyword search keeps big employers' result sets small.
    let posts = locationFilter ? await run(locationFilter) : [];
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
  },
};

// ---------------------------------------------------------------------------
// iCIMS: careers-<co>.icims.com  (slug = host)
// ---------------------------------------------------------------------------
const icims: Connector = {
  id: "icims",
  label: "iCIMS",
  detect: match(/((?:[a-z0-9-]+\.)?[a-z0-9-]+)\.icims\.com/, (m) => (/^(www|cdn|static|assets)$/.test(m[1]) ? null : `${m[1]}.icims.com`)),
  boardUrl: (host) => `https://${host}/jobs/search?ss=1`,
  pages: (host) => pages(`https://${host}/jobs/search?ss=1&in_iframe=1`, "pr", 10, 0),
  jobLink: () => /\/jobs\/(\d+)\/[^/?#]+\/job/,
};

// ---------------------------------------------------------------------------
// SAP SuccessFactors: careerN.successfactors.com/career?company=<id>
// (slug "careerN.successfactors.com|company"). Many use a branded
// "Recruiting Marketing" site instead, which is read via JSON-LD/links.
// ---------------------------------------------------------------------------
const successfactors: Connector = {
  id: "successfactors",
  label: "SAP SuccessFactors",
  detect: match(/(career\d*\.successfactors\.(?:com|eu))\/(?:career|sfcareer\/[a-z]+)\?[^"'\s]*?company=([A-Za-z0-9_]+)/i, (m) => `${m[1]}|${m[2]}`),
  boardUrl: (slug) => {
    const [host, co] = slug.split("|");
    return `https://${host}/career?company=${co}`;
  },
  pages: (slug) => {
    const [host, co] = slug.split("|");
    return [`https://${host}/career?company=${co}&career_ns=job_listing_summary&navBarLevel=JOB_SEARCH`];
  },
  jobLink: () => /career_job_req_id=(\d+)/,
  limited: true,
};

// ---------------------------------------------------------------------------
// Oracle Recruiting Cloud: <pod>.fa.<dc>.oraclecloud.com/hcmUI/CandidateExperience/en/sites/<SITE>
// (slug "host/SITE")
// ---------------------------------------------------------------------------
const oracle: Connector = {
  id: "oracle",
  label: "Oracle Recruiting Cloud",
  detect: match(/([a-z0-9-]+\.fa\.[a-z0-9-]+\.oraclecloud\.com)\/hcmUI\/CandidateExperience\/[a-z-]+\/sites\/([A-Za-z0-9_]+)/i, (m) => `${m[1]}/${m[2]}`),
  boardUrl: (slug) => {
    const [host, site] = slug.split("/");
    return `https://${host}/hcmUI/CandidateExperience/en/sites/${site}`;
  },
  api: async (slug, { locationFilter }) => {
    const [host, site] = slug.split("/");
    type Req = { Id: string; Title: string; PostedDate?: string; PrimaryLocation?: string; WorkplaceType?: string; JobFamily?: string };
    type R = { items?: { TotalJobsCount?: number; requisitionList?: Req[] }[] };
    const kw = locationFilter ? `,location=${encodeURIComponent(`"${locationFilter}"`)}` : "";
    const run = (finderExtra: string) => {
      let total = Infinity;
      return paginate(async (p) => {
        if (p * 25 >= Math.min(total, 1000)) return [];
        const finder = `findReqs;siteNumber=${site},limit=25,offset=${p * 25},sortBy=POSTING_DATES_DESC${finderExtra}`;
        const r = await getJson<R>(
          `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=${finder}`
        );
        if (p === 0) total = r.items?.[0]?.TotalJobsCount ?? 0;
        return r.items?.[0]?.requisitionList ?? [];
      });
    };
    let reqs = kw ? await run(kw).catch(() => []) : [];
    if (reqs.length === 0) reqs = await run("");
    return reqs.map((r) => ({
      external_id: String(r.Id),
      title: r.Title,
      department: r.JobFamily ?? null,
      location: r.PrimaryLocation ?? null,
      remote: /remote/i.test(r.WorkplaceType ?? "") || REMOTE_RE.test(r.PrimaryLocation ?? ""),
      url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${r.Id}`,
      posted_at: toIso(r.PostedDate),
    }));
  },
};

// ---------------------------------------------------------------------------
// Oracle Taleo: <co>.taleo.net/careersection/<section>/...  (slug "co/section")
// ---------------------------------------------------------------------------
const taleo: Connector = {
  id: "taleo",
  label: "Oracle Taleo",
  detect: match(/([a-z0-9-]+)\.taleo\.net\/careersection\/([A-Za-z0-9_]+)/i, (m) => `${m[1]}/${m[2]}`),
  boardUrl: (slug) => {
    const [co, section] = slug.split("/");
    return `https://${co}.taleo.net/careersection/${section}/jobsearch.ftl?lang=en`;
  },
  jobLink: () => /jobdetail\.ftl\?job=([A-Za-z0-9_-]+)/,
  limited: true,
};

// ---------------------------------------------------------------------------
// UKG Pro Recruiting (UltiPro): recruiting.ultipro.com/<TENANT>/JobBoard/<guid>
// (slug "host/TENANT/guid")
// ---------------------------------------------------------------------------
const ukgpro: Connector = {
  id: "ukgpro",
  label: "UKG Pro Recruiting",
  detect: match(/(recruiting\d*\.ultipro\.com|[a-z0-9-]+\.rec\.pro\.ukg\.net)\/([A-Za-z0-9]+)\/JobBoard\/([0-9a-f-]{36})/i, (m) => `${m[1]}/${m[2]}/${m[3]}`),
  boardUrl: (slug) => {
    const [host, tenant, guid] = slug.split("/");
    return `https://${host}/${tenant}/JobBoard/${guid}`;
  },
  api: async (slug) => {
    const [host, tenant, guid] = slug.split("/");
    const base = `https://${host}/${tenant}/JobBoard/${guid}`;
    type Opp = {
      Id: string; Title: string; PostedDate?: string; JobCategoryName?: string; IsRemote?: boolean; FullTime?: boolean;
      Locations?: { LocalizedDescription?: string; Address?: { City?: string; State?: { Code?: string } } }[];
    };
    type R = { opportunities?: Opp[]; totalCount?: number };
    let total = Infinity;
    const opps = await paginate(async (p) => {
      if (p * 50 >= Math.min(total, 1000)) return [];
      const r = await postJson<R>(`${base}/JobBoardView/LoadSearchResults`, {
        opportunitySearch: {
          Top: 50, Skip: p * 50, QueryString: "",
          OrderBy: [{ Value: "postedDateDesc", PropertyName: "PostedDate", Ascending: false }],
          Filters: [],
        },
        matchCriteria: { PreferredJobs: [], Educations: [], LicenseAndCertifications: [], Skills: [], hasNoLicenses: false, SkippedSkills: [] },
      });
      if (p === 0) total = r.totalCount ?? 0;
      return r.opportunities ?? [];
    });
    return opps.map((o) => {
      const l = o.Locations?.[0];
      const location = joinLoc(l?.Address?.City, l?.Address?.State?.Code) ?? l?.LocalizedDescription ?? null;
      return {
        external_id: o.Id,
        title: o.Title,
        department: o.JobCategoryName ?? null,
        location,
        remote: Boolean(o.IsRemote) || REMOTE_RE.test(location ?? ""),
        url: `${base}/OpportunityDetail?opportunityId=${o.Id}`,
        posted_at: toIso(o.PostedDate),
      };
    });
  },
};

// ---------------------------------------------------------------------------
// UKG Ready (Kronos Workforce Ready): secureN.saashr.com/ta/<id>.careers
// ---------------------------------------------------------------------------
const ukgready: Connector = {
  id: "ukgready",
  label: "UKG Ready",
  detect: match(/((?:secure\d*\.)?saashr\.com\/ta\/[0-9A-Za-z]+\.careers)/i),
  boardUrl: (slug) => `https://${slug}?CareersSearch`,
  jobLink: () => /ShowJob[^"']*?[?&]JobId=(\d+)/i,
  limited: true,
};

// ---------------------------------------------------------------------------
// ADP Workforce Now: workforcenow.adp.com/...recruitment.html?cid=<guid>
// ---------------------------------------------------------------------------
const adp: Connector = {
  id: "adp",
  label: "ADP Recruiting Management",
  detect: match(/workforcenow\.adp\.com\/mascsr\/default\/mdf\/recruitment\/recruitment\.html\?[^"'\s]*?cid=([0-9a-f-]{36})/i),
  boardUrl: (cid) => `https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=${cid}&lang=en_US`,
  api: async (cid) => {
    type Req = {
      itemID: string; requisitionTitle: string; postDate?: string;
      requisitionLocations?: { nameCode?: { shortName?: string }; address?: { cityName?: string; countrySubdivisionLevel1?: { codeValue?: string } } }[];
      organizationalUnits?: { nameCode?: { shortName?: string } }[];
    };
    type R = { jobRequisitions?: Req[]; meta?: { totalNumber?: number } };
    let total = Infinity;
    const reqs = await paginate(async (p) => {
      if (p * 20 >= Math.min(total, 1000)) return [];
      const r = await getJson<R>(
        `https://workforcenow.adp.com/mascsr/default/careercenter/public/events/staffing/v1/job-requisitions?cid=${cid}&lang=en_US&locale=en_US&$top=20&$skip=${p * 20}`
      );
      if (p === 0) total = r.meta?.totalNumber ?? 0;
      return r.jobRequisitions ?? [];
    });
    return reqs.map((r) => {
      const l = r.requisitionLocations?.[0];
      const location = joinLoc(l?.address?.cityName, l?.address?.countrySubdivisionLevel1?.codeValue) ?? l?.nameCode?.shortName ?? null;
      return {
        external_id: r.itemID,
        title: r.requisitionTitle,
        department: r.organizationalUnits?.[0]?.nameCode?.shortName ?? null,
        location,
        remote: REMOTE_RE.test(`${location ?? ""} ${r.requisitionTitle}`),
        url: `https://workforcenow.adp.com/mascsr/default/mdf/recruitment/recruitment.html?cid=${cid}&lang=en_US&selectedMenuKey=CurrentOpenings&jobId=${r.itemID}`,
        posted_at: toIso(r.postDate),
      };
    });
  },
};

// ---------------------------------------------------------------------------
// SmartRecruiters: jobs.smartrecruiters.com/<Company>  (public Posting API)
// ---------------------------------------------------------------------------
const smartrecruiters: Connector = {
  id: "smartrecruiters",
  label: "SmartRecruiters",
  detect: match(/(?:jobs|careers)\.smartrecruiters\.com\/([A-Za-z0-9_-]+)/, (m) => (/^(oneclick-ui|sr-jobs|embed|static)$/i.test(m[1]) ? null : m[1])),
  boardUrl: (co) => `https://jobs.smartrecruiters.com/${co}`,
  api: async (co) => {
    type P = {
      id: string; name: string; releasedDate?: string; department?: { label?: string };
      location?: { city?: string; region?: string; remote?: boolean; fullLocation?: string };
    };
    type R = { content?: P[]; totalFound?: number };
    let total = Infinity;
    const posts = await paginate(async (p) => {
      if (p * 100 >= Math.min(total, 2000)) return [];
      const r = await getJson<R>(`https://api.smartrecruiters.com/v1/companies/${encodeURIComponent(co)}/postings?limit=100&offset=${p * 100}`);
      if (p === 0) total = r.totalFound ?? 0;
      return r.content ?? [];
    });
    return posts.map((p) => ({
      external_id: p.id,
      title: p.name,
      department: p.department?.label ?? null,
      location: p.location?.fullLocation ?? joinLoc(p.location?.city, p.location?.region),
      remote: Boolean(p.location?.remote),
      url: `https://jobs.smartrecruiters.com/${co}/${p.id}`,
      posted_at: toIso(p.releasedDate),
    }));
  },
};

// ---------------------------------------------------------------------------
// Dayforce: jobs.dayforcehcm.com/<locale>/<client>/<board>  (slug "client/board")
// ---------------------------------------------------------------------------
const dayforce: Connector = {
  id: "dayforce",
  label: "Dayforce",
  detect: match(/jobs\.dayforcehcm\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)/, (m) => (m[1] === "api" ? null : `${m[1]}/${m[2]}`)),
  boardUrl: (slug) => `https://jobs.dayforcehcm.com/en-US/${slug}`,
  jobLink: (slug) => new RegExp(`${esc(slug)}/jobs/(\\d+)`),
  limited: true,
};

// ---------------------------------------------------------------------------
// Avature: <co>.avature.net/<portal>  (slug "host/portal")
// ---------------------------------------------------------------------------
const avature: Connector = {
  id: "avature",
  label: "Avature",
  detect: match(/([a-z0-9-]+\.avature\.net)\/([A-Za-z0-9_]+)/i, (m) => (/^(static|_?resources?)$/i.test(m[2]) ? null : `${m[1]}/${m[2]}`)),
  boardUrl: (slug) => `https://${slug}/SearchJobs`,
  pages: (slug) => Array.from({ length: 10 }, (_, i) => `https://${slug}/SearchJobs?jobOffset=${i * 20}&jobRecordsPerPage=20`),
  jobLink: () => /\/JobDetail\/(?:[^"'/]+\/)?(\d+)/,
};

// ---------------------------------------------------------------------------
// Eightfold AI: <co>.eightfold.ai/careers  (needs the company's domain)
// ---------------------------------------------------------------------------
// Slug: "<sub>" or "<sub>?location=...&filter_distance=..." — location search
// settings copied from a careers link (e.g. eaton.eightfold.ai/careers?location=
// Cleveland%2C+Ohio%2C+US&filter_distance=80) so big employers return local roles.
const EIGHTFOLD_PARAMS = ["location", "filter_distance", "filter_include_remote"];

function eightfoldSlug(m: RegExpMatchArray): string | null {
  const sub = notReserved(m[1]);
  if (!sub) return null;
  const query = new URLSearchParams((m[2] ?? "").replace(/&amp;/g, "&"));
  const keep = new URLSearchParams();
  for (const k of EIGHTFOLD_PARAMS) {
    const v = query.get(k);
    if (v) keep.set(k, v);
  }
  return keep.size ? `${sub}?${keep}` : sub;
}

function parseEightfoldSlug(slug: string) {
  const [sub, qs = ""] = slug.split("?");
  return { sub, params: new URLSearchParams(qs) };
}

const eightfold: Connector = {
  id: "eightfold",
  label: "Eightfold AI",
  detect: match(/([a-z0-9-]+)\.eightfold\.ai\/careers\/?(?:\?([^"'\s<>#]*))?/i, eightfoldSlug),
  boardUrl: (slug) => {
    const { sub, params } = parseEightfoldSlug(slug);
    return `https://${sub}.eightfold.ai/careers${params.size ? `?${params}` : ""}`;
  },
  api: async (slug, { website }) => {
    const { sub, params } = parseEightfoldSlug(slug);
    // The API wants the employer's own domain (e.g. eaton.com).
    let domain = `${sub}.com`;
    if (website) {
      const host = new URL(website).hostname.replace(/^(www|careers|jobs)\./, "");
      if (!host.endsWith("eightfold.ai")) domain = host;
    }
    const search = new URLSearchParams({ domain });
    params.forEach((v, k) => search.set(k, v));
    if (params.has("location")) search.set("sort_by", "distance");

    type P = { id: number; name: string; location?: string; locations?: string[]; department?: string; t_create?: number; canonicalPositionUrl?: string; work_location_option?: string };
    type R = { positions?: P[]; count?: number };
    const out: P[] = [];
    let total = Infinity;
    // Page by what the server actually returns (it may cap the page size).
    while (out.length < Math.min(total, 1000)) {
      search.set("start", String(out.length));
      search.set("num", "100");
      const r = await getJson<R>(`https://${sub}.eightfold.ai/api/apply/v2/jobs?${search}`);
      if (total === Infinity) total = r.count ?? 0;
      const page = r.positions ?? [];
      if (page.length === 0) break;
      out.push(...page);
    }
    return out.map((p) => ({
      external_id: String(p.id),
      title: p.name,
      department: p.department ?? null,
      location: p.location ?? p.locations?.[0] ?? null,
      remote: /remote/i.test(p.work_location_option ?? "") || REMOTE_RE.test(p.location ?? ""),
      url: p.canonicalPositionUrl ?? `https://${sub}.eightfold.ai/careers?pid=${p.id}`,
      posted_at: p.t_create ? new Date(p.t_create * 1000).toISOString() : null,
    }));
  },
  jobLink: () => /[?&]pid=(\d+)|\/careers\/job\/(\d+)/,
};

// ---------------------------------------------------------------------------
// IBM Kenexa BrassRing: sjobs.brassring.com/TGnewUI/...partnerid=X&siteid=Y
// ---------------------------------------------------------------------------
const brassring: Connector = {
  id: "brassring",
  label: "IBM Kenexa BrassRing",
  detect: match(/sjobs\.brassring\.com\/TGnewUI\/Search\/Home\/Home\?partnerid=(\d+)(?:&amp;|&)siteid=(\d+)/i, (m) => `${m[1]}/${m[2]}`),
  boardUrl: (slug) => {
    const [partner, site] = slug.split("/");
    return `https://sjobs.brassring.com/TGnewUI/Search/Home/Home?partnerid=${partner}&siteid=${site}`;
  },
  jobLink: () => /jobdetails\?[^"']*?jobid=(\d+)/i,
  limited: true,
};

// ---------------------------------------------------------------------------
// Greenhouse / Lever / Ashby: public JSON job-board APIs
// ---------------------------------------------------------------------------
const greenhouse: Connector = {
  id: "greenhouse",
  label: "Greenhouse",
  detect: match(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board(?:\/js)?\?for=)?([A-Za-z0-9_-]+)/, (m) => notReserved(m[1])),
  boardUrl: (slug) => `https://job-boards.greenhouse.io/${slug}`,
  api: async (slug) => {
    type R = { jobs: { id: number; title: string; absolute_url: string; updated_at?: string; first_published?: string; location?: { name?: string }; departments?: { name: string }[] }[] };
    const data = await getJson<R>(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`);
    return data.jobs.map((j) => ({
      external_id: String(j.id),
      title: j.title,
      department: j.departments?.[0]?.name ?? null,
      location: j.location?.name ?? null,
      remote: REMOTE_RE.test(j.location?.name ?? ""),
      url: j.absolute_url,
      posted_at: j.first_published ?? j.updated_at ?? null,
    }));
  },
};

const lever: Connector = {
  id: "lever",
  label: "Lever",
  detect: match(/jobs\.(?:eu\.)?lever\.co\/([A-Za-z0-9_-]+)/, (m) => notReserved(m[1])),
  boardUrl: (slug) => `https://jobs.lever.co/${slug}`,
  api: async (slug) => {
    type R = { id: string; text: string; hostedUrl: string; createdAt?: number; workplaceType?: string; categories?: { location?: string; team?: string; department?: string } }[];
    const data = await getJson<R>(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
    return data.map((j) => ({
      external_id: j.id,
      title: j.text,
      department: j.categories?.department ?? j.categories?.team ?? null,
      location: j.categories?.location ?? null,
      remote: j.workplaceType === "remote" || REMOTE_RE.test(j.categories?.location ?? ""),
      url: j.hostedUrl,
      posted_at: toIso(j.createdAt),
    }));
  },
};

const ashby: Connector = {
  id: "ashby",
  label: "Ashby",
  detect: match(/jobs\.ashbyhq\.com\/([A-Za-z0-9_.-]+)/, (m) => notReserved(m[1])),
  boardUrl: (slug) => `https://jobs.ashbyhq.com/${slug}`,
  api: async (slug) => {
    type R = { jobs: { id: string; title: string; jobUrl: string; department?: string; location?: string; isRemote?: boolean; publishedAt?: string; isListed?: boolean }[] };
    const data = await getJson<R>(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`);
    return data.jobs.filter((j) => j.isListed !== false).map((j) => ({
      external_id: j.id,
      title: j.title,
      department: j.department ?? null,
      location: j.location ?? null,
      remote: Boolean(j.isRemote) || REMOTE_RE.test(j.location ?? ""),
      url: j.jobUrl,
      posted_at: j.publishedAt ?? null,
    }));
  },
};

// ---------------------------------------------------------------------------
// Jobvite: jobs.jobvite.com/<company>
// ---------------------------------------------------------------------------
const jobvite: Connector = {
  id: "jobvite",
  label: "Jobvite",
  detect: match(/jobs\.jobvite\.com\/([A-Za-z0-9_-]+)/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://jobs.jobvite.com/${co}/jobs`,
  jobLink: (co) => new RegExp(`/${esc(co)}/job/([A-Za-z0-9]+)`),
};

// ---------------------------------------------------------------------------
// Workable: apply.workable.com/<account>  (public widget API)
// ---------------------------------------------------------------------------
const workable: Connector = {
  id: "workable",
  label: "Workable",
  detect: (html) =>
    match(/apply\.workable\.com\/(?:api\/v\d\/(?:widget\/)?accounts\/)?([A-Za-z0-9_-]+)/, (m) => notReserved(m[1]))(html) ??
    match(/([a-z0-9-]+)\.workable\.com/, (m) => (/^(apply|www|help|resources|api|jobs)$/.test(m[1]) ? null : m[1]))(html),
  boardUrl: (acct) => `https://apply.workable.com/${acct}/`,
  api: async (acct) => {
    type R = { jobs?: { title: string; shortcode: string; url?: string; application_url?: string; city?: string; state?: string; country?: string; telecommuting?: boolean; department?: string; published_on?: string; created_at?: string }[] };
    const r = await getJson<R>(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(acct)}`);
    return (r.jobs ?? []).map((j) => ({
      external_id: j.shortcode,
      title: j.title,
      department: j.department || null,
      location: joinLoc(j.city, j.state),
      remote: Boolean(j.telecommuting),
      url: j.url ?? `https://apply.workable.com/${acct}/j/${j.shortcode}/`,
      posted_at: toIso(j.published_on ?? j.created_at),
    }));
  },
};

// ---------------------------------------------------------------------------
// Teamtailor: <co>.teamtailor.com  (public RSS feed)
// ---------------------------------------------------------------------------
const teamtailor: Connector = {
  id: "teamtailor",
  label: "Teamtailor",
  detect: match(/([a-z0-9-]+)\.teamtailor\.com/, (m) => (/^(www|app|career|assets|api|support)$/.test(m[1]) ? null : m[1])),
  boardUrl: (co) => `https://${co}.teamtailor.com/jobs`,
  pages: (co) => [`https://${co}.teamtailor.com/jobs.rss`, `https://${co}.teamtailor.com/jobs`],
  jobLink: () => /\/jobs\/(\d+)-/,
};

// ---------------------------------------------------------------------------
// Pinpoint: <co>.pinpointhq.com  (public postings.json)
// ---------------------------------------------------------------------------
const pinpoint: Connector = {
  id: "pinpoint",
  label: "Pinpoint",
  detect: match(/([a-z0-9-]+)\.pinpointhq\.com/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.pinpointhq.com/`,
  api: async (co) => {
    type P = { id: string | number; title: string; url?: string; path?: string; location?: { name?: string; city?: string; province?: string }; workplace_type?: string; job?: { department?: { name?: string } }; department?: string };
    const r = await getJson<{ data?: P[] }>(`https://${co}.pinpointhq.com/postings.json`);
    return (r.data ?? []).map((p) => {
      const location = p.location?.name ?? joinLoc(p.location?.city, p.location?.province);
      return {
        external_id: String(p.id),
        title: p.title,
        department: p.job?.department?.name ?? p.department ?? null,
        location,
        remote: /remote/i.test(p.workplace_type ?? "") || REMOTE_RE.test(location ?? ""),
        url: p.url ?? `https://${co}.pinpointhq.com${p.path ?? `/en/postings/${p.id}`}`,
        posted_at: null,
      };
    });
  },
  jobLink: () => /\/postings\/([0-9a-f-]+)/,
};

// ---------------------------------------------------------------------------
// Recruitee: <co>.recruitee.com  (public offers API)
// ---------------------------------------------------------------------------
const recruitee: Connector = {
  id: "recruitee",
  label: "Recruitee",
  detect: match(/([a-z0-9-]+)\.recruitee\.com/, (m) => (/^(www|app|api|docs|support|careers)$/.test(m[1]) ? null : m[1])),
  boardUrl: (co) => `https://${co}.recruitee.com/`,
  api: async (co) => {
    type R = { offers?: { id: number; title: string; careers_url: string; location?: string; city?: string; state_code?: string; remote?: boolean; department?: string; published_at?: string }[] };
    const r = await getJson<R>(`https://${co}.recruitee.com/api/offers/`);
    return (r.offers ?? []).map((o) => ({
      external_id: String(o.id),
      title: o.title,
      department: o.department ?? null,
      location: o.location ?? joinLoc(o.city, o.state_code),
      remote: Boolean(o.remote),
      url: o.careers_url,
      posted_at: toIso(o.published_at),
    }));
  },
};

// ---------------------------------------------------------------------------
// JazzHR: <co>.applytojob.com/apply
// ---------------------------------------------------------------------------
const jazzhr: Connector = {
  id: "jazzhr",
  label: "JazzHR",
  detect: match(/([a-z0-9-]+)\.applytojob\.com/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.applytojob.com/apply`,
  jobLink: () => /applytojob\.com\/apply\/([A-Za-z0-9]{6,})\//,
};

// ---------------------------------------------------------------------------
// Breezy HR: <co>.breezy.hr  (public /json feed)
// ---------------------------------------------------------------------------
const breezy: Connector = {
  id: "breezy",
  label: "Breezy HR",
  detect: match(/([a-z0-9-]+)\.breezy\.hr/, (m) => (/^(www|app|api|help|assets|marketplace)$/.test(m[1]) ? null : m[1])),
  boardUrl: (co) => `https://${co}.breezy.hr/`,
  api: async (co) => {
    type R = { id: string; name: string; url: string; published_date?: string; department?: string; location?: { name?: string; is_remote?: boolean } }[];
    const r = await getJson<R>(`https://${co}.breezy.hr/json`);
    return r.map((j) => ({
      external_id: j.id,
      title: j.name,
      department: j.department ?? null,
      location: j.location?.name ?? null,
      remote: Boolean(j.location?.is_remote) || REMOTE_RE.test(j.location?.name ?? ""),
      url: j.url,
      posted_at: toIso(j.published_date),
    }));
  },
};

// ---------------------------------------------------------------------------
// BambooHR: <co>.bamboohr.com/careers  (public careers list JSON)
// ---------------------------------------------------------------------------
const bamboohr: Connector = {
  id: "bamboohr",
  label: "BambooHR",
  detect: match(/([a-z0-9-]+)\.bamboohr\.com\/(?:careers|jobs)/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.bamboohr.com/careers`,
  api: async (co) => {
    type R = { result?: { id: string | number; jobOpeningName: string; departmentLabel?: string; location?: { city?: string; state?: string }; atsLocation?: { city?: string; state?: string }; isRemote?: boolean | null; locationType?: string }[] };
    const r = await getJson<R>(`https://${co}.bamboohr.com/careers/list`);
    return (r.result ?? []).map((j) => {
      const l = j.location?.city ? j.location : j.atsLocation;
      return {
        external_id: String(j.id),
        title: j.jobOpeningName,
        department: j.departmentLabel ?? null,
        location: joinLoc(l?.city, l?.state),
        remote: Boolean(j.isRemote) || j.locationType === "1",
        url: `https://${co}.bamboohr.com/careers/${j.id}`,
        posted_at: null,
      };
    });
  },
};

// ---------------------------------------------------------------------------
// Rippling: ats.rippling.com/<board>
// ---------------------------------------------------------------------------
const rippling: Connector = {
  id: "rippling",
  label: "Rippling Recruiting",
  detect: match(/ats\.rippling\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]+)/, (m) => notReserved(m[1])),
  boardUrl: (b) => `https://ats.rippling.com/${b}/jobs`,
  api: async (b) => {
    type J = { uuid: string; name: string; url?: string; department?: { label?: string }; workLocation?: { label?: string }; workLocations?: string[] };
    const r = await getJson<J[] | { items?: J[] }>(`https://api.rippling.com/platform/api/ats/v1/board/${encodeURIComponent(b)}/jobs`);
    const list = Array.isArray(r) ? r : r.items ?? [];
    return list.map((j) => {
      const location = j.workLocation?.label ?? j.workLocations?.[0] ?? null;
      return {
        external_id: j.uuid,
        title: j.name,
        department: j.department?.label ?? null,
        location,
        remote: REMOTE_RE.test(location ?? ""),
        url: j.url ?? `https://ats.rippling.com/${b}/jobs/${j.uuid}`,
        posted_at: null,
      };
    });
  },
  jobLink: (b) => new RegExp(`/${esc(b)}/jobs/([0-9a-f-]{36})`),
};

// ---------------------------------------------------------------------------
// Zoho Recruit: <co>.zohorecruit.com/jobs/Careers
// ---------------------------------------------------------------------------
const zoho: Connector = {
  id: "zoho",
  label: "Zoho Recruit",
  detect: match(/([a-z0-9-]+\.zohorecruit\.(?:com|eu|in|com\.au))/, (m) => (/^(www|help)\./.test(m[1]) ? null : m[1])),
  boardUrl: (host) => `https://${host}/jobs/Careers`,
  jobLink: () => /\/jobs\/Careers\/(\d+)\//,
};

// ---------------------------------------------------------------------------
// ApplicantStack: <co>.applicantstack.com/x/openings
// ---------------------------------------------------------------------------
const applicantstack: Connector = {
  id: "applicantstack",
  label: "ApplicantStack",
  detect: match(/([a-z0-9-]+)\.applicantstack\.com/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.applicantstack.com/x/openings`,
  jobLink: () => /\/x\/detail\/([a-z0-9]+)/i,
};

// ---------------------------------------------------------------------------
// Paycom: paycomonline.net/v4/ats/web.php/jobs?clientkey=<KEY>
// ---------------------------------------------------------------------------
const paycom: Connector = {
  id: "paycom",
  label: "Paycom",
  detect: match(/paycomonline\.net\/v4\/ats\/web\.php\/(?:jobs|portal)[^"'\s]*?clientkey=([A-Za-z0-9]+)/i),
  boardUrl: (key) => `https://www.paycomonline.net/v4/ats/web.php/jobs?clientkey=${key}`,
  jobLink: () => /ViewJobDetails\?[^"']*?job=(\d+)/i,
  limited: true,
};

// ---------------------------------------------------------------------------
// Paylocity: recruiting.paylocity.com/Recruiting/Jobs/All/<guid>
// The listing page embeds its jobs as JSON (window.pageData).
// ---------------------------------------------------------------------------
const paylocity: Connector = {
  id: "paylocity",
  label: "Paylocity",
  detect: match(/recruiting\.paylocity\.com\/recruiting\/Jobs\/(?:All|List)\/([0-9a-f-]{36})/i),
  boardUrl: (guid) => `https://recruiting.paylocity.com/Recruiting/Jobs/All/${guid}`,
  api: async (guid) => {
    const { text } = await getText(`https://recruiting.paylocity.com/Recruiting/Jobs/All/${guid}`);
    const raw = text.match(/window\.pageData\s*=\s*(\{[\s\S]*?\});\s*(?:<\/script>|window\.)/)?.[1];
    if (!raw) return [];
    type J = { JobId: number; JobTitle: string; PublishedDate?: string; LocationName?: string; IsRemote?: boolean; HiringDepartment?: string; JobLocation?: { City?: string; State?: string } };
    const data = JSON.parse(raw) as { Jobs?: J[] };
    return (data.Jobs ?? []).map((j) => {
      const location = joinLoc(j.JobLocation?.City, j.JobLocation?.State) ?? j.LocationName ?? null;
      return {
        external_id: String(j.JobId),
        title: j.JobTitle,
        department: j.HiringDepartment ?? null,
        location,
        remote: Boolean(j.IsRemote) || REMOTE_RE.test(location ?? ""),
        url: `https://recruiting.paylocity.com/Recruiting/Jobs/Details/${j.JobId}`,
        posted_at: toIso(j.PublishedDate),
      };
    });
  },
  jobLink: () => /\/Recruiting\/Jobs\/Details\/(\d+)/i,
};

// ---------------------------------------------------------------------------
// isolved Hire: <co>.isolvedhire.com/jobs
// ---------------------------------------------------------------------------
const isolved: Connector = {
  id: "isolved",
  label: "isolved",
  detect: match(/([a-z0-9-]+)\.isolvedhire\.com/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.isolvedhire.com/jobs/`,
  jobLink: () => /isolvedhire\.com\/jobs\/(\d+)/,
};

// ---------------------------------------------------------------------------
// Paycor: recruitingbypaycor.com/career/CareerHome.action?clientId=<id>
// ---------------------------------------------------------------------------
const paycor: Connector = {
  id: "paycor",
  label: "Paycor",
  detect: match(/recruitingbypaycor\.com\/career\/[A-Za-z]+\.action\?[^"'\s]*?clientId=([A-Za-z0-9]+)/i),
  boardUrl: (id) => `https://recruitingbypaycor.com/career/CareerHome.action?clientId=${id}`,
  jobLink: () => /JobIntroduction\.action\?[^"']*?\bid=([A-Za-z0-9]+)/i,
};

// ---------------------------------------------------------------------------
// Hireology: careers.hireology.com/<org>
// ---------------------------------------------------------------------------
const hireology: Connector = {
  id: "hireology",
  label: "Hireology",
  detect: match(/careers\.hireology\.com\/([A-Za-z0-9_-]+)/, (m) => notReserved(m[1])),
  boardUrl: (org) => `https://careers.hireology.com/${org}`,
  jobLink: (org) => new RegExp(`/${esc(org)}/(\\d+)/description`),
};

// ---------------------------------------------------------------------------
// Frontline AppliTrack (K-12): applitrack.com/<district>/onlineapp
// ---------------------------------------------------------------------------
const applitrack: Connector = {
  id: "applitrack",
  label: "Frontline AppliTrack",
  detect: match(/applitrack\.com\/([A-Za-z0-9_-]+)\/onlineapp/i, (m) => notReserved(m[1])),
  boardUrl: (d) => `https://www.applitrack.com/${d}/onlineapp/default.aspx?all=1`,
  pages: (d) => [`https://www.applitrack.com/${d}/onlineapp/jobpostings/Output.asp?all=1`],
  jobLink: () => /AppliTrackJobId=(\d+)/i,
};

// ---------------------------------------------------------------------------
// SchoolSpring (K-12): <district>.schoolspring.com
// ---------------------------------------------------------------------------
const schoolspring: Connector = {
  id: "schoolspring",
  label: "SchoolSpring",
  detect: match(/([a-z0-9-]+)\.schoolspring\.com/, (m) => (/^(www|api|static|help)$/.test(m[1]) ? null : m[1])),
  boardUrl: (d) => `https://${d}.schoolspring.com/`,
  jobLink: () => /[?&]jobid=(\d+)|\/job\/(\d+)/i,
  limited: true,
};

// ---------------------------------------------------------------------------
// PeopleAdmin (higher ed / government): <inst>.peopleadmin.com/postings
// ---------------------------------------------------------------------------
const peopleadmin: Connector = {
  id: "peopleadmin",
  label: "PeopleAdmin",
  detect: match(/([a-z0-9-]+\.peopleadmin\.com)/, (m) => (/^(www|help|support)\./.test(m[1]) ? null : m[1])),
  boardUrl: (host) => `https://${host}/postings/search`,
  pages: (host) => pages(`https://${host}/postings/search`, "page", 15),
  jobLink: () => /\/postings\/(\d+)(?:[/?#"']|$)/,
};

// ---------------------------------------------------------------------------
// PageUp: careers.pageuppeople.com/<id>/<site>
// ---------------------------------------------------------------------------
const pageup: Connector = {
  id: "pageup",
  label: "PageUp",
  detect: match(/careers\.pageuppeople\.com\/(\d+)\/([A-Za-z0-9_-]+)/, (m) => `${m[1]}/${m[2]}`),
  boardUrl: (slug) => `https://careers.pageuppeople.com/${slug}/en-us/listing/`,
  pages: (slug) => [`https://careers.pageuppeople.com/${slug}/en-us/listing/?page-items=200`],
  jobLink: () => /\/job\/(\d+)\//,
};

// ---------------------------------------------------------------------------
// NEOGOV (governmentjobs.com): www.governmentjobs.com/careers/<agency>
// ---------------------------------------------------------------------------
const neogov: Connector = {
  id: "neogov",
  label: "NEOGOV",
  detect: match(/governmentjobs\.com\/careers\/([A-Za-z0-9_-]+)/i, (m) => (/^(home|jobs)$/i.test(m[1]) ? null : m[1])),
  boardUrl: (a) => `https://www.governmentjobs.com/careers/${a}`,
  pages: (a) => pages(`https://www.governmentjobs.com/careers/home/index?agency=${a}&sort=PostingDate&isDescendingSort=true`, "page", 10),
  jobLink: (a) => new RegExp(`/careers/${esc(a)}/jobs/(\\d+)`, "i"),
};

// ---------------------------------------------------------------------------
// Tenstreet (driver hiring)
// ---------------------------------------------------------------------------
const tenstreet: Connector = {
  id: "tenstreet",
  label: "Tenstreet",
  detect: match(/(?:intelliapp\d*\.driverapponline\.com|[a-z0-9-]+\.tenstreet\.com)\/[^"'\s]*?(?:companyId|company_id|cid)=(\d+)/i),
  boardUrl: (id) => `https://intelliapp2.driverapponline.com/c/?uri_b=ia_${id}`,
  limited: true,
};

// ---------------------------------------------------------------------------
// Harri (hospitality): harri.com/<brand>
// ---------------------------------------------------------------------------
const harri: Connector = {
  id: "harri",
  label: "Harri",
  detect: match(/(?:www\.)?harri\.com\/([A-Za-z0-9_-]+)/, (m) => (/^(employers|blog|about|login|signup|jobs|search|pricing|resources|contact)$/i.test(m[1]) ? null : m[1])),
  boardUrl: (b) => `https://harri.com/${b}`,
  jobLink: () => /harri\.com\/[^/"']+\/job\/(\d+)/,
  limited: true,
};

// ---------------------------------------------------------------------------
// Fountain (hourly hiring): jobs.fountain.com/<co> or <co>.fountain.com
// ---------------------------------------------------------------------------
const fountain: Connector = {
  id: "fountain",
  label: "Fountain",
  detect: (html) =>
    match(/jobs\.fountain\.com\/([A-Za-z0-9_-]+)/, (m) => notReserved(m[1]))(html) ??
    match(/([a-z0-9-]+)\.fountain\.com/, (m) => (/^(www|jobs|app|api|help|support|web)$/.test(m[1]) ? null : `sub:${m[1]}`))(html),
  boardUrl: (s) => (s.startsWith("sub:") ? `https://${s.slice(4)}.fountain.com/` : `https://jobs.fountain.com/${s}`),
  jobLink: () => /\/apply\/([A-Za-z0-9_-]+)/,
  limited: true,
};

// ---------------------------------------------------------------------------
// Paradox (conversational hiring). Two shapes:
//  - Career sites Paradox hosts on the company's own domain (assets from
//    cdn.sites.paradox.ai), slug "site:<host>". Their job list is rendered by
//    JavaScript and the JSON API refuses non-browsers, but every job is in the
//    sitemap and each job page carries schema.org JobPosting data.
//  - <co>.paradox.ai boards, slug "<co>".
// ---------------------------------------------------------------------------
const PARADOX_NOT_A_COMPANY = /^(www|app|api|help|olivia|cdn|static|sites|assets|images|media)$/;
const PARADOX_DETAIL_LIMIT = 100; // job pages read per sync; beyond this, titles come from the URL

async function paradoxSitemapJobUrls(host: string): Promise<string[]> {
  const seen = new Set<string>();
  const jobs = new Set<string>();
  const queue = [`https://${host}/sitemap.xml`];
  while (queue.length && seen.size < 20) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    const { text } = await getText(url);
    for (const [, loc] of text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      let u: URL;
      try {
        u = new URL(loc);
      } catch {
        continue;
      }
      if (u.hostname !== host) continue;
      if (/\/job\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)) jobs.add(u.toString());
      else if (/\.xml$/i.test(u.pathname) && !/content/i.test(u.pathname)) queue.push(u.toString());
    }
  }
  return [...jobs];
}

const titleFromJobUrl = (url: string) =>
  decodeURIComponent(new URL(url).pathname.split("/job/")[0].split("/").pop() ?? "")
    .replace(/-+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

async function paradoxSiteJobs(host: string): Promise<FetchedJob[]> {
  const urls = await paradoxSitemapJobUrls(host);
  const idOf = (url: string) => url.match(/\/job\/([A-Za-z0-9_-]+)/)?.[1] ?? url;
  const detailed = new Map<string, FetchedJob>();
  const toRead = urls.slice(0, PARADOX_DETAIL_LIMIT);
  for (let i = 0; i < toRead.length; i += 5) {
    await Promise.all(
      toRead.slice(i, i + 5).map(async (url) => {
        try {
          const { text } = await getText(url);
          const job = jobsFromJsonLd(text, url)[0];
          if (job) detailed.set(url, { ...job, external_id: idOf(url), url });
        } catch {
          // fall back to the title in the URL below
        }
      })
    );
  }
  return urls.map(
    (url) =>
      detailed.get(url) ?? {
        external_id: idOf(url),
        title: titleFromJobUrl(url),
        department: null,
        location: null,
        remote: false,
        url,
        posted_at: null,
      }
  );
}

const paradox: Connector = {
  id: "paradox",
  label: "Paradox",
  detect: (html) => {
    // detectAts passes "<page url>\n<html>"; a Paradox-hosted site is identified by its assets.
    if (/cdn\.sites\.paradox\.ai\/paradox-prod-careersites\//.test(html)) {
      try {
        return `site:${new URL(html.slice(0, html.indexOf("\n")).trim()).hostname}`;
      } catch {
        // no page URL: fall through
      }
    }
    return match(/([a-z0-9-]+)\.paradox\.ai/, (m) => (PARADOX_NOT_A_COMPANY.test(m[1]) ? null : m[1]))(html);
  },
  boardUrl: (s) => (s.startsWith("site:") ? `https://${s.slice(5)}/jobs` : `https://${s}.paradox.ai/`),
  api: async (s) => (s.startsWith("site:") ? paradoxSiteJobs(s.slice(5)) : []),
  jobLink: () => /\/job\/([A-Za-z0-9_-]+)/,
  limited: true,
};

// ---------------------------------------------------------------------------
// Cornerstone OnDemand: <co>.csod.com/ux/ats/careersite/<id>/home
// ---------------------------------------------------------------------------
const cornerstone: Connector = {
  id: "cornerstone",
  label: "Cornerstone",
  detect: match(/([a-z0-9-]+)\.csod\.com\/ux\/ats\/careersite\/(\d+)/i, (m) => `${m[1]}/${m[2]}`),
  boardUrl: (slug) => {
    const [co, site] = slug.split("/");
    return `https://${co}.csod.com/ux/ats/careersite/${site}/home?c=${co}`;
  },
  jobLink: () => /\/requisition\/(\d+)/,
  limited: true,
};

// ---------------------------------------------------------------------------
// JobAppNetwork
// ---------------------------------------------------------------------------
const jobappnetwork: Connector = {
  id: "jobappnetwork",
  label: "JobAppNetwork",
  detect: match(/((?:[a-z0-9-]+\.)?jobappnetwork\.com\/[^"'\s<>]*)/i, (m) => (/^(www\.)?jobappnetwork\.com\/?$/i.test(m[1]) ? null : m[1].replace(/[)."]+$/, ""))),
  boardUrl: (path) => `https://${path}`,
  jobLink: () => /[?&](?:job|jobid|posting)=([A-Za-z0-9-]+)/i,
  limited: true,
};

// ---------------------------------------------------------------------------
// ClearCompany: <co>.clearcompany.com/careers
// ---------------------------------------------------------------------------
const clearcompany: Connector = {
  id: "clearcompany",
  label: "ClearCompany",
  detect: match(/([a-z0-9-]+)\.clearcompany\.com\/careers/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.clearcompany.com/careers/jobs`,
  jobLink: () => /\/careers\/jobs\/([0-9a-f-]{8,})/i,
};

// ---------------------------------------------------------------------------
// ApplicantPro: <co>.applicantpro.com/jobs
// ---------------------------------------------------------------------------
const applicantpro: Connector = {
  id: "applicantpro",
  label: "ApplicantPro",
  detect: match(/([a-z0-9-]+)\.applicantpro\.com/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://${co}.applicantpro.com/jobs/`,
  jobLink: () => /applicantpro\.com\/jobs\/(\d+)/,
};

// ---------------------------------------------------------------------------
// ATS by Mitratech (formerly Hirebridge / Circa-era products)
// ---------------------------------------------------------------------------
const mitratech: Connector = {
  id: "mitratech",
  label: "ATS by Mitratech",
  detect: match(/((?:[a-z0-9-]+\.)?(?:hirebridge\.com|mitratech\.com\/[^"'\s]*careers)[^"'\s<>]*)/i, (m) => m[1]),
  boardUrl: (path) => `https://${path}`,
  jobLink: () => /[?&](?:jid|jobid|job)=(\d+)/i,
  limited: true,
};

// ---------------------------------------------------------------------------
// Crelate: jobs.crelate.com/portal/<co>
// ---------------------------------------------------------------------------
const crelate: Connector = {
  id: "crelate",
  label: "Crelate",
  detect: match(/jobs\.crelate\.com\/portal\/([A-Za-z0-9_-]+)/, (m) => notReserved(m[1])),
  boardUrl: (co) => `https://jobs.crelate.com/portal/${co}`,
  jobLink: (co) => new RegExp(`/portal/${esc(co)}/job/([A-Za-z0-9_-]+)`),
};

// ---------------------------------------------------------------------------
// Bullhorn (staffing): public REST search used by Bullhorn career portals
// slug "publicRestHost|corpToken"
// ---------------------------------------------------------------------------
const bullhorn: Connector = {
  id: "bullhorn",
  label: "Bullhorn",
  detect: match(/(public-rest\d+\.bullhornstaffing\.com)(?::443)?\/rest-services\/([A-Za-z0-9]+)/i, (m) => `${m[1]}|${m[2]}`),
  boardUrl: (slug) => `https://${slug.split("|")[0]}/rest-services/${slug.split("|")[1]}/search/JobOrder?query=(isOpen:1)&fields=id,title`,
  api: async (slug) => {
    const [host, token] = slug.split("|");
    type J = { id: number; title: string; dateLastPublished?: number; publishedCategory?: { name?: string }; address?: { city?: string; state?: string }; isWorkFromHome?: boolean };
    type R = { data?: J[]; total?: number };
    let total = Infinity;
    const jobs = await paginate(async (p) => {
      if (p * 200 >= Math.min(total, 1000)) return [];
      const r = await getJson<R>(
        `https://${host}/rest-services/${token}/search/JobOrder?query=(isOpen:1%20AND%20isDeleted:0)&fields=id,title,dateLastPublished,publishedCategory(name),address(city,state),isWorkFromHome&count=200&start=${p * 200}&sort=-dateLastPublished`
      );
      if (p === 0) total = r.total ?? 0;
      return r.data ?? [];
    });
    return jobs.map((j) => {
      const location = joinLoc(j.address?.city, j.address?.state);
      return {
        external_id: String(j.id),
        title: j.title,
        department: j.publishedCategory?.name ?? null,
        location,
        remote: Boolean(j.isWorkFromHome) || REMOTE_RE.test(location ?? ""),
        url: `https://${host}/rest-services/${token}/entity/JobOrder/${j.id}`,
        posted_at: toIso(j.dateLastPublished),
      };
    });
  },
};

// ---------------------------------------------------------------------------
// Infor HR (Lawson) Candidate Self-Service:
//   <tenant>.cloud.infor.com[:port]/lmghr/CandidateSelfService/controller.servlet
//     ?dataarea=..&context.session.key.HROrganization=..&context.session.key.JobBoard=..
// The job list is built by a JavaScript app with no public feed, so we link to it.
// slug "host[:port]|dataarea|org|board"
// ---------------------------------------------------------------------------
const infor: Connector = {
  id: "infor",
  label: "Infor",
  detect: (html) => {
    const m = html.match(/([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:cloud\.)?infor\.com(?::\d+)?)\/([a-z0-9]+)\/CandidateSelfService\/controller\.servlet\?([^"'\s<>#]+)/i);
    if (!m) return null;
    const q = new URLSearchParams(m[3].replace(/&amp;/g, "&"));
    const area = q.get("dataarea") ?? m[2];
    const org = q.get("context.session.key.HROrganization") ?? "";
    const board = q.get("context.session.key.JobBoard") ?? "EXTERNAL";
    return `${m[1]}|${m[2]}|${area}|${org}|${board}`;
  },
  boardUrl: (slug) => {
    const [host, app, area, org, board] = slug.split("|");
    const q = new URLSearchParams({ dataarea: area });
    if (org) q.set("context.session.key.HROrganization", org);
    q.set("context.session.key.JobBoard", board);
    return `https://${host}/${app}/CandidateSelfService/controller.servlet?${q}`;
  },
  limited: true,
};

/** All connectors, in detection order. */
export const CONNECTORS: Connector[] = [
  workday, icims, successfactors, oracle, taleo, ukgpro, ukgready, adp, smartrecruiters, dayforce,
  avature, eightfold, brassring, greenhouse, lever, ashby, jobvite, workable, teamtailor, pinpoint,
  recruitee, jazzhr, breezy, bamboohr, rippling, zoho, applicantstack, paycom, paylocity, isolved,
  paycor, hireology, applitrack, schoolspring, peopleadmin, pageup, neogov, tenstreet, harri,
  fountain, paradox, cornerstone, jobappnetwork, clearcompany, applicantpro, mitratech, crelate, bullhorn,
  infor,
];

export const CONNECTOR_BY_ID = new Map(CONNECTORS.map((c) => [c.id, c]));

/** Read jobs with the connector's API, falling back to reading its listing page. */
export async function runConnector(c: Connector, slug: string, ctx: FetchContext): Promise<FetchedJob[]> {
  let apiError: unknown = null;
  if (c.api) {
    try {
      const jobs = await c.api(slug, ctx);
      if (jobs.length || (!c.jobLink && !c.pages)) return jobs;
    } catch (e) {
      apiError = e;
    }
  }
  try {
    const jobs = await scrapeListing(c.pages?.(slug) ?? [c.boardUrl(slug)], c.jobLink?.(slug));
    if (jobs.length || !apiError) return jobs;
  } catch (e) {
    if (!apiError) throw e;
  }
  throw apiError;
}
