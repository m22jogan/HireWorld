import { safeFetchText } from "../net";

export const UA = "Mozilla/5.0 (compatible; HireWorld/0.1; job map)";
export const REMOTE_RE = /\b(remote|telecommute|work from home)\b/i;

/** Normalised job shape returned by every connector (no DB ids yet). */
export interface FetchedJob {
  external_id: string;
  title: string;
  department: string | null;
  location: string | null;
  remote: boolean;
  url: string;
  posted_at: string | null;
}

export interface FetchContext {
  /** e.g. "Akron": lets connectors that support search narrow results. */
  locationFilter: string | null;
  /** The company's website, when known (some boards need its domain). */
  website: string | null;
}

export async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(url, {
      signal: AbortSignal.timeout(15_000),
      ...(init?.cache ? {} : { next: { revalidate: 3600 } }), // cache live GETs for an hour
      ...init,
      headers: { Accept: "application/json", "User-Agent": UA, ...init?.headers },
    });
    // Rate limited: wait (as asked, or 2s, 4s, 8s) and try again.
    if (res.status !== 429 || attempt === 3) break;
    const after = Number(res.headers.get("retry-after"));
    await new Promise((r) => setTimeout(r, Math.min(after > 0 ? after * 1000 : 2000 * 2 ** attempt, 15_000)));
  }
  if (!res.ok) {
    const host = new URL(url).host;
    if (res.status === 401 || res.status === 403) {
      throw new Error(`${host} doesn't allow automated access to its job list (${res.status})`);
    }
    throw new Error(`${host} responded ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function postJson<T>(url: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  return getJson<T>(url, {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

/** Fetches page text through the public-hosts-only guard. Throws on HTTP errors. */
export async function getText(url: string): Promise<{ url: string; text: string }> {
  const r = await safeFetchText(url, { timeoutMs: 15_000 });
  if (!r.ok) throw new Error(`${new URL(url).host} responded with an error`);
  return { url: r.url, text: r.text };
}

export const toIso = (v: unknown): string | null => {
  if (v == null || v === "") return null;
  const d = new Date(typeof v === "number" ? v : String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};

export const joinLoc = (...parts: (string | null | undefined)[]) =>
  parts.map((p) => p?.trim()).filter(Boolean).join(", ") || null;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&([a-z0-9#]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

export const stripTags = (s: string) =>
  decodeEntities(s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** Fetch pages one after another until one comes back empty (or we hit the cap). */
export async function paginate<T>(
  fetchPage: (page: number) => Promise<T[]>,
  { maxPages = 50 }: { maxPages?: number } = {}
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < maxPages; page++) {
    const items = await fetchPage(page);
    out.push(...items);
    if (items.length === 0) break;
  }
  return out;
}
