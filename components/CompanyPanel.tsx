"use client";

import { useEffect, useMemo, useState } from "react";
import type { Company, Job } from "@/lib/types";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; jobs: Job[]; source: "db" | "live" };

export default function CompanyPanel({ company, onBack }: { company: Company; onBack: () => void }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const [filter, setFilter] = useState("");
  const [remoteOnly, setRemoteOnly] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setState({ status: "loading" });
    fetch(`/api/companies/${encodeURIComponent(company.id)}/jobs`)
      .then(async (r) => {
        const d = await r.json();
        if (cancelled) return;
        if (!r.ok) setState({ status: "error", message: d.error ?? "Could not load jobs" });
        else setState({ status: "ready", jobs: d.jobs, source: d.source });
      })
      .catch((e) => !cancelled && setState({ status: "error", message: String(e) }));
    return () => {
      cancelled = true;
    };
  }, [company.id]);

  const jobs = useMemo(() => {
    if (state.status !== "ready") return [];
    const q = filter.trim().toLowerCase();
    return state.jobs.filter(
      (j) =>
        (!remoteOnly || j.remote) &&
        (!q || [j.title, j.department, j.location].some((f) => f?.toLowerCase().includes(q)))
    );
  }, [state, filter, remoteOnly]);

  return (
    <section className="panel">
      <button className="back" onClick={onBack}>← All companies</button>
      <h2>{company.name}</h2>
      <p className="meta">
        {[company.industry, company.address].filter(Boolean).join(" · ")}
      </p>
      {company.website && (
        <a className="site" href={company.website} target="_blank" rel="noreferrer">
          Careers site ↗
        </a>
      )}

      <div className="job-filters">
        <input
          type="search"
          placeholder="Filter roles…"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <label>
          <input type="checkbox" checked={remoteOnly} onChange={(e) => setRemoteOnly(e.target.checked)} />
          Remote
        </label>
      </div>

      {state.status === "loading" && <p className="muted">Loading open positions…</p>}
      {state.status === "error" && <p className="error">{state.message}</p>}
      {state.status === "ready" && company.ats_provider === "manual" && (
        <p className="muted">
          Open positions for {company.name} aren&apos;t connected yet.
          {company.website ? " Check their careers site above." : ""}
        </p>
      )}
      {state.status === "ready" && company.ats_provider !== "manual" && (
        <>
          <p className="count">
            {jobs.length} of {state.jobs.length} open position{state.jobs.length === 1 ? "" : "s"}
            {state.source === "live" ? " · fetched live" : " · from daily sync"}
          </p>
          <ul className="jobs">
            {jobs.map((j) => (
              <li key={j.id}>
                <a href={j.url} target="_blank" rel="noreferrer">
                  <span className="title">{j.title}</span>
                  <span className="meta">
                    {[j.department, j.location, j.remote ? "Remote" : null].filter(Boolean).join(" · ")}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
