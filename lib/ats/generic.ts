// Reads job listings out of a careers page without a vendor API:
//  1. schema.org JobPosting JSON-LD (what Google for Jobs reads),
//  2. RSS / Atom feed items,
//  3. links whose URL matches the vendor's job-detail pattern.
import { decodeEntities, getText, joinLoc, REMOTE_RE, stripTags, toIso, type FetchedJob } from "./util";

type Ld = Record<string, unknown>;

function* walk(node: unknown): Generator<Ld> {
  if (Array.isArray(node)) for (const n of node) yield* walk(n);
  else if (node && typeof node === "object") {
    const o = node as Ld;
    yield o;
    if (o["@graph"]) yield* walk(o["@graph"]);
    if (o.itemListElement) yield* walk(o.itemListElement);
    if (o.item) yield* walk(o.item);
  }
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function ldLocation(loc: unknown): string | null {
  const first = Array.isArray(loc) ? loc[0] : loc;
  const addr = (first as Ld | undefined)?.address as Ld | string | undefined;
  if (!addr) return null;
  if (typeof addr === "string") return addr;
  return joinLoc(str(addr.addressLocality), str(addr.addressRegion));
}

export function jobsFromJsonLd(html: string, pageUrl: string): FetchedJob[] {
  const out: FetchedJob[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(re)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    for (const o of walk(data)) {
      const type = o["@type"];
      if (type !== "JobPosting" && !(Array.isArray(type) && type.includes("JobPosting"))) continue;
      const title = str(o.title);
      if (!title) continue;
      const url = str(o.url) ?? pageUrl;
      const id = o.identifier as Ld | string | undefined;
      const location = ldLocation(o.jobLocation);
      out.push({
        external_id: (typeof id === "object" ? String(id?.value ?? "") : str(id)) || url + "#" + title,
        title: decodeEntities(title),
        department: null,
        location,
        remote: o.jobLocationType === "TELECOMMUTE" || REMOTE_RE.test(`${title} ${location ?? ""}`),
        url: new URL(url, pageUrl).toString(),
        posted_at: toIso(o.datePosted),
      });
    }
  }
  return out;
}

export function jobsFromFeed(xml: string): FetchedJob[] {
  if (!/<(rss|feed)\b/i.test(xml)) return [];
  const out: FetchedJob[] = [];
  for (const m of xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)) {
    const block = m[0];
    const tag = (name: string) => {
      const t = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1];
      return t ? stripTags(t.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")) : null;
    };
    const link = tag("link") || block.match(/<link[^>]+href=["']([^"']+)/i)?.[1] || null;
    const title = tag("title");
    if (!title || !link) continue;
    const location = tag("tt:location") ?? tag("location") ?? tag("job:location");
    out.push({
      external_id: tag("guid") ?? tag("id") ?? link,
      title,
      department: tag("tt:department") ?? tag("category"),
      location,
      remote: REMOTE_RE.test(`${title} ${location ?? ""}`),
      url: decodeEntities(link),
      posted_at: toIso(tag("pubDate") ?? tag("published") ?? tag("updated")),
    });
  }
  return out;
}

const NOT_A_TITLE = /^(apply( now)?|view( job| details)?|learn more|details|more|read more|see more|\d+)$/i;

export function jobsFromLinks(html: string, pageUrl: string, jobLink: RegExp): FetchedJob[] {
  const byId = new Map<string, FetchedJob>();
  for (const m of html.matchAll(/<a\b[^>]*?href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let href: string;
    try {
      href = new URL(decodeEntities(m[1]), pageUrl).toString();
    } catch {
      continue;
    }
    const hit = href.match(jobLink);
    if (!hit) continue;
    const id = hit.slice(1).find(Boolean) ?? href;
    const title = stripTags(m[2]);
    if (!title || title.length > 200 || NOT_A_TITLE.test(title)) {
      if (!byId.has(id)) byId.set(id, { external_id: id, title: "", department: null, location: null, remote: false, url: href, posted_at: null });
      continue;
    }
    const prev = byId.get(id);
    if (!prev || !prev.title || title.length > prev.title.length) {
      byId.set(id, { external_id: id, title, department: null, location: null, remote: REMOTE_RE.test(title), url: href, posted_at: null });
    }
  }
  return [...byId.values()].filter((j) => j.title);
}

/** Read one or more listing pages; stops paging when a page adds nothing new. */
export async function scrapeListing(pageUrls: string[], jobLink?: RegExp): Promise<FetchedJob[]> {
  const all = new Map<string, FetchedJob>();
  for (const pageUrl of pageUrls) {
    const { url, text } = await getText(pageUrl);
    const found = [
      ...jobsFromJsonLd(text, url),
      ...jobsFromFeed(text),
      ...(jobLink ? jobsFromLinks(text, url, jobLink) : []),
    ];
    const before = all.size;
    for (const j of found) if (!all.has(j.external_id)) all.set(j.external_id, j);
    if (all.size === before) break;
  }
  return [...all.values()];
}
