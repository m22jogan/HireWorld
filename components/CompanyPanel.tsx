"use client";

import { useEffect, useMemo, useState } from "react";
import { areaOf } from "@/lib/nearby";
import type { Company, Job } from "@/lib/types";
import { useAccount } from "./account";
import { useDiscovery } from "./useDiscovery";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; jobs: Job[]; source: "db" | "live" };

export default function CompanyPanel({
  company: initial,
  onBack,
  onUpdated,
  initialFilter = "",
  initialRemote = false,
}: {
  company: Company;
  onBack: () => void;
  onUpdated: (c: Company) => void;
  /** Pre-fill the role filter (e.g. from a job search). */
  initialFilter?: string;
  initialRemote?: boolean;
}) {
  const account = useAccount();
  const company = useDiscovery(initial, onUpdated)!;
  const searching = company.discovery_status === "pending";
  const [state, setState] = useState<State>({ status: "loading" });
  const [filter, setFilter] = useState(initialFilter);
  const [remoteOnly, setRemoteOnly] = useState(initialRemote);
  // Big employers are pinned at their HQ but hire everywhere: default to the
  // roles in the pin's state, with all locations one click away.
  const [scope, setScope] = useState<"near" | "all">("near");
  const area = useMemo(() => areaOf(company.address), [company.address]);

  useEffect(() => {
    if (searching) return;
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
  }, [company.id, company.ats_provider, searching]);

  const nearCount = useMemo(
    () => (state.status === "ready" && area ? state.jobs.filter((j) => area.test(j.location)).length : 0),
    [state, area]
  );
  const total = state.status === "ready" ? state.jobs.length : 0;
  // Only worth offering when some, but not all, roles are near the pin.
  const scoped = area != null && nearCount > 0 && nearCount < total;
  const nearOnly = scoped && scope === "near";

  const jobs = useMemo(() => {
    if (state.status !== "ready") return [];
    const q = filter.trim().toLowerCase();
    return state.jobs.filter(
      (j) =>
        (!nearOnly || area!.test(j.location)) &&
        (!remoteOnly || j.remote) &&
        (!q || [j.title, j.department, j.location].some((f) => f?.toLowerCase().includes(q)))
    );
  }, [state, filter, remoteOnly, nearOnly, area]);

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

      {!searching && state.status === "ready" && scoped && (
        <div className="scope" role="group" aria-label="Job locations">
          <button type="button" aria-pressed={scope === "near"} onClick={() => setScope("near")}>
            In {area!.name} <span>{nearCount.toLocaleString("en-US")}</span>
          </button>
          <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>
            All locations <span>{total.toLocaleString("en-US")}</span>
          </button>
        </div>
      )}

      {!searching && state.status === "loading" && <p className="muted">Loading open positions…</p>}
      {state.status === "error" && (
        <p className="muted">
          We couldn&apos;t load {company.name}&apos;s openings automatically: {state.message}{" "}
          {company.board_url && (
            <a href={company.board_url} target="_blank" rel="noreferrer">
              View openings{company.ats_label ? ` on ${company.ats_label}` : ""} ↗
            </a>
          )}
        </p>
      )}
      {searching && (
        <p className="searching">
          <span className="spinner" aria-hidden /> Finding {company.name}&apos;s careers page and open roles…
        </p>
      )}
      {!searching && state.status === "ready" && company.ats_provider === "manual" && (
        <ConnectForm company={company} onStarted={onUpdated} />
      )}
      {!searching && state.status === "ready" && company.ats_provider !== "manual" && (
        <>
          <p className="count">
            {jobs.length} of {nearOnly ? nearCount : state.jobs.length} open position{(nearOnly ? nearCount : state.jobs.length) === 1 ? "" : "s"}
            {nearOnly ? ` in ${area!.name}` : ""}
            {company.ats_label ? ` · via ${company.ats_label}` : ""}
            {state.source === "live" ? " · fetched live" : " · from daily sync"}
          </p>
          {state.jobs.length === 0 && (
            <p className="muted">
              {company.discovery_note ?? "No open roles were found right now."}{" "}
              {company.board_url && (
                <a href={company.board_url} target="_blank" rel="noreferrer">
                  View openings{company.ats_label ? ` on ${company.ats_label}` : ""} ↗
                </a>
              )}
            </p>
          )}
          <ul className="jobs">
            {jobs.map((j) => {
              const saved = account.isSaved(j);
              return (
                <li key={j.id} className="row">
                  <a href={j.url} target="_blank" rel="noreferrer">
                    <span className="title">{j.title}</span>
                    <span className="meta">
                      {[j.department, j.location, j.remote ? "Remote" : null].filter(Boolean).join(" · ")}
                    </span>
                  </a>
                  {account.enabled && (
                    <button
                      className={`icon${saved ? " on" : ""}`}
                      aria-pressed={saved}
                      aria-label={saved ? "Remove from saved jobs" : "Save job"}
                      title={account.user ? (saved ? "Saved" : "Save job") : "Sign in to save jobs"}
                      onClick={() => account.toggleSaveJob(j, company.name)}
                    >
                      {saved ? "★" : "☆"}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function ConnectForm({ company, onStarted }: { company: Company; onStarted: (c: Company) => void }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(`/api/companies/${encodeURIComponent(company.id)}/connect`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ website: url }),
      });
      const d = await r.json();
      if (r.ok) onStarted(d as Company);
      else setError(d.error ?? "Something went wrong.");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="connect">
      <p className="muted">
        {company.discovery_note
          ? `We couldn't find ${company.name}'s open roles automatically. ${company.discovery_note}`
          : `Open positions for ${company.name} aren't connected yet.`}
        {company.website ? " You can still check their careers site above." : ""}
      </p>
      <form className="add-form" onSubmit={submit}>
        <label>
          Know their careers page?
          <input type="text" inputMode="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="company.com/careers" />
          <small>We recognize ~50 hiring systems, incl. Workday, iCIMS, UKG, ADP, Paylocity and Greenhouse.</small>
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" type="submit" disabled={busy}>{busy ? "Starting…" : "Find open roles"}</button>
      </form>
    </div>
  );
}
