"use client";

import { useRef, useState } from "react";
import { RESUME_MAX_BYTES, RESUME_TYPES, useAccount, type SavedSearch } from "./account";

type Tab = "jobs" | "searches" | "resumes";

export default function AccountPanel({
  onBack,
  onRunSearch,
}: {
  onBack: () => void;
  onRunSearch: (s: SavedSearch) => void;
}) {
  const a = useAccount();
  const [tab, setTab] = useState<Tab>("jobs");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  if (!a.user) return null;
  const name = (a.user.user_metadata?.full_name as string | undefined) ?? a.user.email;

  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      await a.uploadResume(file);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  return (
    <section className="panel">
      <button className="back" onClick={onBack}>← All companies</button>
      <h2>My HireWorld</h2>
      <p className="meta">
        Signed in as {name} ·{" "}
        <button className="link" onClick={a.signOut}>Sign out</button>
      </p>

      <div className="tabs" role="tablist">
        {([
          ["jobs", `Saved jobs (${a.savedJobs.length})`],
          ["searches", `Searches (${a.searches.length})`],
          ["resumes", `Resumes (${a.resumes.length})`],
        ] as [Tab, string][]).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "active" : ""} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "jobs" && (
        <ul className="jobs">
          {a.savedJobs.length === 0 && <li className="muted">Tap ☆ next to a role to save it here.</li>}
          {a.savedJobs.map((j) => (
            <li key={j.id} className="row">
              <a href={j.url} target="_blank" rel="noreferrer">
                <span className="title">{j.title}</span>
                <span className="meta">{[j.company_name, j.location].filter(Boolean).join(" · ")}</span>
              </a>
              <button className="icon" aria-label="Remove" title="Remove" onClick={() => a.removeSavedJob(j.id)}>★</button>
            </li>
          ))}
        </ul>
      )}

      {tab === "searches" && (
        <ul className="company-list">
          {a.searches.length === 0 && (
            <li className="muted">Search for a role (e.g. “nurse”), then press “Save search”.</li>
          )}
          {a.searches.map((s) => (
            <li key={s.id} className="row">
              <button onClick={() => onRunSearch(s)}>
                <span className="name">{s.name}</span>
                <span className="meta">Saved {new Date(s.created_at).toLocaleDateString()}</span>
              </button>
              <button className="icon" aria-label="Delete search" title="Delete" onClick={() => a.deleteSearch(s.id)}>✕</button>
            </li>
          ))}
        </ul>
      )}

      {tab === "resumes" && (
        <div>
          <p className="muted">
            Private to you. PDF or Word, up to {RESUME_MAX_BYTES / 1024 / 1024} MB.
          </p>
          <input
            ref={fileInput}
            type="file"
            accept={Object.keys(RESUME_TYPES).join(",") + ",.pdf,.doc,.docx"}
            hidden
            onChange={(e) => upload(e.target.files?.[0])}
          />
          <button className="primary" disabled={busy} onClick={() => fileInput.current?.click()}>
            {busy ? "Uploading…" : "Upload a resume"}
          </button>
          {error && <p className="error">{error}</p>}
          <ul className="jobs">
            {a.resumes.map((r) => (
              <li key={r.id} className="row">
                <button className="file" onClick={() => a.openResume(r).catch((e) => setError(e.message))}>
                  <span className="title">{r.file_name}</span>
                  <span className="meta">
                    {(r.size_bytes / 1024).toFixed(0)} KB · {new Date(r.created_at).toLocaleDateString()}
                  </span>
                </button>
                <button
                  className="icon"
                  aria-label="Delete resume"
                  title="Delete"
                  onClick={() => confirm(`Delete ${r.file_name}?`) && a.deleteResume(r)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
