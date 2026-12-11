"use client";

import { APIProvider } from "@vis.gl/react-google-maps";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Company } from "@/lib/types";
import { AccountProvider, useAccount, type SavedSearch } from "./account";
import AccountPanel from "./AccountPanel";
import AddCompanyPanel, { type Draft } from "./AddCompanyPanel";
import CompanyMap from "./CompanyMap";
import CompanyPanel from "./CompanyPanel";
import { usePlaces, useSuggestions } from "./usePlaces";

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

export default function HireWorld() {
  if (!API_KEY) {
    return (
      <div className="setup-needed">
        <h1>HireWorld</h1>
        <p>
          The map needs a Google Maps API key. Add <code>NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> to your
          environment variables (Vercel → Settings → Environment Variables) and redeploy.
        </p>
      </div>
    );
  }
  return (
    <APIProvider apiKey={API_KEY} libraries={["places", "marker"]}>
      <AccountProvider>
        <App />
      </AccountProvider>
    </APIProvider>
  );
}

function App() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picking, setPicking] = useState(false);
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [showAccount, setShowAccount] = useState(false);
  const [jobMatches, setJobMatches] = useState<Record<string, number>>({});
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const places = usePlaces();
  const account = useAccount();

  // Companies with stored openings matching the search text / remote switch.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2 && !remoteOnly) return setJobMatches({});
    let cancelled = false;
    const t = setTimeout(() => {
      fetch(`/api/jobs/search?q=${encodeURIComponent(q)}&remote=${remoteOnly ? 1 : 0}`)
        .then((r) => r.json())
        .then((d) => !cancelled && setJobMatches(d && !d.error ? d : {}))
        .catch(() => !cancelled && setJobMatches({}));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, remoteOnly]);

  // Arrivals from the landing page: /map?q=nurse, /map?near=1, /map?company=<id>. Also sign-in errors.
  const [autoLocate, setAutoLocate] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("auth_error")) setError("Google sign-in didn't complete. Please try again.");
    const q = params.get("q")?.trim();
    if (q) setQuery(q.slice(0, 100));
    if (params.get("remote") === "1") setRemoteOnly(true);
    if (params.get("near") === "1") setAutoLocate(true);
    const company = params.get("company");
    if (company) setSelectedId(company.slice(0, 100));
    if (params.size) window.history.replaceState(null, "", "/map");
  }, []);

  const load = useCallback(() => {
    fetch("/api/companies", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setCompanies(d) : setError(d.error ?? "Failed to load")))
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(load, [load]);

  const select = (id: string | null) => {
    setDraft(null);
    setShowAccount(false);
    setSelectedId(id);
  };

  const runSearch = (s: SavedSearch) => {
    select(null);
    setQuery(s.query);
    setRemoteOnly(s.remote_only);
  };

  async function saveSearch() {
    try {
      await account.saveSearch(query, remoteOnly);
      if (account.user) {
        setSavedNotice("Search saved");
        setTimeout(() => setSavedNotice(null), 2000);
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }

  /** A Google Maps business was picked (search result or map icon). */
  const pickPlace = useCallback(
    async (placeId: string) => {
      const existing = companies.find((c) => c.google_place_id === placeId);
      if (existing) return select(existing.id);
      setPicking(true);
      try {
        const p = await places.details(placeId);
        if (!p) return;
        const again = companies.find((c) => c.google_place_id === p.placeId);
        if (again) return select(again.id);
        setSelectedId(null);
        setDraft({ lat: p.lat, lng: p.lng, place: p });
        setQuery("");
      } catch (e) {
        setError(`Couldn't load that place from Google Maps (${(e as Error).message}).`);
      } finally {
        setPicking(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [companies, places.details]
  );

  const filtering = query.trim().length > 0 || remoteOnly;
  const nameMatch = useCallback(
    (c: Company) => {
      const q = query.trim().toLowerCase();
      return Boolean(q) && [c.name, c.industry, c.address].some((f) => f?.toLowerCase().includes(q));
    },
    [query]
  );
  const visible = useMemo(() => {
    if (!filtering) return companies;
    // Remote-only shows companies with remote roles (matching the text, if any).
    if (remoteOnly) return companies.filter((c) => jobMatches[c.id]);
    return companies.filter((c) => nameMatch(c) || jobMatches[c.id]);
  }, [companies, filtering, remoteOnly, nameMatch, jobMatches]);

  const showList = !draft && !selectedId && !showAccount;
  const { results: suggestions, loading: suggesting } = useSuggestions(showList ? query : "", places.suggest);
  const known = new Set(companies.map((c) => c.google_place_id).filter(Boolean));
  const newPlaces = suggestions.filter((s) => !known.has(s.placeId));

  const selected = companies.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="brand">
          <div className="brand-row">
            <h1><a href="/" className="home-link">HireWorld</a></h1>
            {account.enabled && account.ready && (
              account.user ? (
                <button className="account-btn" onClick={() => { select(null); setShowAccount(true); }}>
                  {account.user.user_metadata?.avatar_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={account.user.user_metadata.avatar_url} alt="" referrerPolicy="no-referrer" />
                  ) : null}
                  My HireWorld
                </button>
              ) : (
                <button className="account-btn" onClick={account.signIn}>Sign in with Google</button>
              )
            )}
          </div>
          <p>Who&apos;s hiring near you. Click a company to see open roles.</p>
          <p className="hint">Company missing? Search for it below, or click it on the map.</p>
        </header>

        <input
          className="search"
          type="search"
          placeholder="Search companies, roles or businesses…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (draft || selectedId || showAccount) select(null);
          }}
        />
        <div className="search-tools">
          <label>
            <input type="checkbox" checked={remoteOnly} onChange={(e) => { setRemoteOnly(e.target.checked); if (!showList) select(null); }} />
            Remote roles only
          </label>
          {filtering && account.enabled && showList && (
            <button className="link" onClick={saveSearch} title={account.user ? "" : "Sign in to save searches"}>
              {savedNotice ?? "☆ Save search"}
            </button>
          )}
        </div>

        {showAccount && account.user ? (
          <AccountPanel onBack={() => setShowAccount(false)} onRunSearch={runSearch} />
        ) : draft ? (
          <AddCompanyPanel
            key={draft.place?.placeId ?? `${draft.lat},${draft.lng}`}
            draft={draft}
            onCancel={() => setDraft(null)}
            onExisting={(id) => select(id)}
            onAdded={(c) => {
              setCompanies((cs) => [...cs, c].sort((a, b) => a.name.localeCompare(b.name)));
              select(c.id);
            }}
          />
        ) : selected ? (
          <CompanyPanel
            key={selected.id}
            company={selected}
            initialFilter={jobMatches[selected.id] && !nameMatch(selected) ? query.trim() : ""}
            initialRemote={remoteOnly}
            onBack={() => select(null)}
            onUpdated={(c) => {
              setCompanies((cs) => cs.map((x) => (x.id === c.id ? { ...x, ...c } : x)));
              load();
            }}
          />
        ) : (
          <>
            <ul className="company-list">
              {error && <li className="error">{error}</li>}
              {visible.map((c) => (
                <li key={c.id}>
                  <button onClick={() => select(c.id)}>
                    <span className="name">
                      {c.name}
                      {filtering && jobMatches[c.id] ? (
                        <span className="badge" title="Matching roles">
                          {jobMatches[c.id]} match{jobMatches[c.id] === 1 ? "" : "es"}
                        </span>
                      ) : typeof c.job_count === "number" && c.job_count > 0 ? (
                        <span className="badge">{c.job_count}</span>
                      ) : null}
                    </span>
                    <span className="meta">
                      {[c.industry, c.address?.split(",").slice(-2).join(",").trim()]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
              {!error && filtering && visible.length === 0 && (
                <li className="muted">
                  No companies or roles on HireWorld match{query ? ` “${query}”` : ""}{remoteOnly ? " (remote)" : ""}.
                </li>
              )}
            </ul>

            {query.trim().length >= 2 && (
              <section className="google-results">
                <h3>Add from Google Maps</h3>
                {picking && <p className="muted">Loading…</p>}
                {!picking && newPlaces.length === 0 && (
                  <p className="muted">{suggesting ? "Searching…" : "No other matches."}</p>
                )}
                <ul className="company-list">
                  {newPlaces.map((s) => (
                    <li key={s.placeId}>
                      <button onClick={() => pickPlace(s.placeId)} disabled={picking}>
                        <span className="name">
                          <span className="plus" aria-hidden>+</span> {s.main}
                        </span>
                        <span className="meta">{s.secondary}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </aside>

      <main className="map">
        <CompanyMap
          companies={visible}
          selectedId={selectedId}
          onSelect={select}
          draft={draft}
          onMapClick={(pos) => {
            setSelectedId(null);
            setDraft(pos);
          }}
          onPlaceClick={pickPlace}
          autoLocate={autoLocate}
        />
      </main>
    </div>
  );
}
