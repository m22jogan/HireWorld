import Link from "next/link";
import { redirect } from "next/navigation";
import LandingMap from "@/components/landing/LandingMap";
import { listCompanies } from "@/lib/data";
import type { Company } from "@/lib/types";

async function loadCompanies(): Promise<Company[]> {
  try {
    return await listCompanies();
  } catch {
    return [];
  }
}

const fmt = (n: number) => n.toLocaleString("en-US");

export default async function Landing({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  // If Supabase falls back to the Site URL (redirect URL not on its allowlist),
  // the sign-in code lands here. Hand it to the callback that exchanges it.
  const { code } = await searchParams;
  if (typeof code === "string" && code) {
    redirect(`/auth/callback?code=${encodeURIComponent(code)}&next=${encodeURIComponent("/map")}`);
  }

  const companies = await loadCompanies();
  // Several pins can share one job board (e.g. a hospital system's campuses);
  // count each board's roles once.
  const seen = new Set<string>();
  const hiring = companies.filter((c) => {
    if ((c.job_count ?? 0) === 0) return false;
    const board = `${c.ats_provider}:${c.ats_slug}`;
    if (seen.has(board)) return false;
    seen.add(board);
    return true;
  });
  const s = { companies: hiring.length, jobs: hiring.reduce((n, c) => n + (c.job_count ?? 0), 0) };
  const featured = [...hiring].sort((a, b) => (b.job_count ?? 0) - (a.job_count ?? 0)).slice(0, 14);

  return (
    <div className="landing">
      <nav className="landing-nav">
        <span className="landing-logo">HireWorld</span>
        <Link href="/map" className="landing-nav-link">Open the map →</Link>
      </nav>

      <header className="landing-hero">
        <h1>See who&apos;s hiring, on a map.</h1>
        <p className="landing-lede">
          HireWorld puts local employers on a map and shows the jobs they have open right now, read straight from
          their own careers sites.
        </p>

        <form action="/map" className="landing-search">
          <input type="search" name="q" placeholder="Try “nurse”, “engineer” or a company name" aria-label="Search jobs or companies" />
          <button type="submit">Search jobs</button>
        </form>

        <div className="landing-ctas">
          <Link href="/map?near=1" className="btn-secondary">◎ Jobs near me</Link>
          <Link href="/map" className="btn-ghost">Browse the whole map</Link>
        </div>

      </header>

      <section className="landing-map" aria-label="Employers on HireWorld">
        <div className="landing-map-card">
          <div className="landing-map-overlay">
            <span><span className="live-dot" />Live openings</span>
            {s.jobs > 0 && (
              <p>
                <strong>{fmt(s.jobs)}</strong> roles at <strong>{fmt(s.companies)}</strong> employers
              </p>
            )}
          </div>
          <LandingMap companies={hiring} />
          <p className="landing-map-hint">Select a city to see who&apos;s hiring · refreshed daily</p>
        </div>
        {featured.length > 0 && (
          <div className="landing-featured">
            {featured.map((c) => (
              <Link key={c.id} href={`/map?company=${encodeURIComponent(c.id)}`} className="featured-chip">
                {c.name} <span>{fmt(c.job_count ?? 0)}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="landing-steps">
        <div>
          <span className="step-num">1</span>
          <h3>Find employers near you</h3>
          <p>Pan the map or search by role. Every pin is a company, with a count of its current openings.</p>
        </div>
        <div>
          <span className="step-num">2</span>
          <h3>See real, current openings</h3>
          <p>Jobs come from each company&apos;s own hiring system and refresh every day, so taken-down roles disappear.</p>
        </div>
        <div>
          <span className="step-num">3</span>
          <h3>Add what&apos;s missing</h3>
          <p>Don&apos;t see a company? Search for it or click it on the map, and HireWorld finds its job board for you.</p>
        </div>
      </section>

      <section className="landing-account">
        <h2>Keep track of your search</h2>
        <p>Sign in with Google to star jobs, save searches and keep your resumes in one place.</p>
        <Link href="/map" className="btn-secondary">Get started</Link>
      </section>

      <footer className="landing-footer">HireWorld · Jobs from employers&apos; own careers sites</footer>
    </div>
  );
}
