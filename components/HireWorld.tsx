"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import type { Company } from "@/lib/types";
import CompanyPanel from "./CompanyPanel";

// Leaflet touches `window`, so the map only renders in the browser.
const CompanyMap = dynamic(() => import("./CompanyMap"), {
  ssr: false,
  loading: () => <div className="map-loading">Loading map…</div>,
});

export default function HireWorld() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/companies")
      .then((r) => r.json())
      .then((d) => (Array.isArray(d) ? setCompanies(d) : setError(d.error ?? "Failed to load")))
      .catch((e) => setError(String(e)));
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return companies;
    return companies.filter((c) =>
      [c.name, c.industry, c.address].some((f) => f?.toLowerCase().includes(q))
    );
  }, [companies, query]);

  const selected = companies.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="app">
      <aside className="sidebar">
        <header className="brand">
          <h1>HireWorld</h1>
          <p>Who&apos;s hiring around Akron, OH. Click a company to see open roles.</p>
        </header>

        <input
          className="search"
          type="search"
          placeholder="Search companies, industries, cities…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {selected ? (
          <CompanyPanel company={selected} onBack={() => setSelectedId(null)} />
        ) : (
          <ul className="company-list">
            {error && <li className="error">{error}</li>}
            {visible.map((c) => (
              <li key={c.id}>
                <button onClick={() => setSelectedId(c.id)}>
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
            {!error && visible.length === 0 && companies.length > 0 && (
              <li className="muted">No companies match “{query}”.</li>
            )}
          </ul>
        )}
      </aside>

      <main className="map">
        <CompanyMap companies={visible} selectedId={selectedId} onSelect={setSelectedId} />
      </main>
    </div>
  );
}
