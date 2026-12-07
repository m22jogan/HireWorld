"use client";

import { APIProvider } from "@vis.gl/react-google-maps";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Company } from "@/lib/types";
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
      <App />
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
  const places = usePlaces();

  const load = useCallback(() => {
    fetch("/api/companies", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setCompanies(d) : setError(d.error ?? "Failed to load")))
      .catch((e) => setError(String(e)));
  }, []);
  useEffect(load, [load]);

  const select = (id: string | null) => {
    setDraft(null);
    setSelectedId(id);
  };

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

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      [c.name, c.industry, c.address].some((f) => f?.toLowerCase().includes(q))
    );
  }, [companies, query]);

  const showList = !draft && !selectedId;
  const { results: suggestions, loading: suggesting } = useSuggestions(showList ? query : "", places.suggest);
  const known = new Set(companies.map((c) => c.google_place_id).filter(Boolean));
  const newPlaces = suggestions.filter((s) => !known.has(s.placeId));

  const selected = companies.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="brand">
          <h1>HireWorld</h1>
          <p>Who&apos;s hiring around Akron, OH. Click a company to see open roles.</p>
          <p className="hint">Company missing? Search for it below, or click it on the map.</p>
        </header>

        <input
          className="search"
          type="search"
          placeholder="Search companies or businesses…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (draft || selectedId) select(null);
          }}
        />

        {draft ? (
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
            company={selected}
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
                      {typeof c.job_count === "number" && c.job_count > 0 && (
                        <span className="badge">{c.job_count}</span>
                      )}
                    </span>
                    <span className="meta">
                      {[c.industry, c.address?.split(",").slice(-2).join(",").trim()]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </button>
                </li>
              ))}
              {!error && query && visible.length === 0 && (
                <li className="muted">No companies on HireWorld match “{query}”.</li>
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
        />
      </main>
    </div>
  );
}
