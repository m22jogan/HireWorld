"use client";

import { useEffect, useState } from "react";
import type { Company } from "@/lib/types";
import type { PlacePick } from "./usePlaces";

/** Where the new company goes; `place` is set when it was picked from Google Maps. */
export type Draft = { lat: number; lng: number; place?: PlacePick };

type Lookup = { name: string | null; address: string | null; website: string | null; category: string | null };

export default function AddCompanyPanel({
  draft,
  onCancel,
  onAdded,
  onExisting,
}: {
  draft: Draft;
  onCancel: () => void;
  onAdded: (c: Company) => void;
  onExisting: (id: string) => void;
}) {
  const { lat, lng, place } = draft;
  const [looking, setLooking] = useState(!place);
  const [name, setName] = useState(place?.name ?? "");
  const [address, setAddress] = useState(place?.address ?? "");
  const [website, setWebsite] = useState(place?.website ?? "");
  const [industry, setIndustry] = useState(place?.industry ?? "");
  const [honeypot, setHoneypot] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ message: string; existingId?: string } | null>(null);

  // Dropped pin (not a Google Maps pick): prefill from OpenStreetMap.
  useEffect(() => {
    if (place) return;
    let cancelled = false;
    setLooking(true);
    setError(null);
    fetch(`/api/lookup?lat=${lat}&lng=${lng}`)
      .then((r) => r.json() as Promise<Lookup>)
      .then((d) => {
        if (cancelled) return;
        setName(d.name ?? "");
        setAddress(d.address ?? "");
        setWebsite(d.website ?? "");
        setIndustry(d.category && d.name ? capitalize(d.category) : "");
      })
      .catch(() => {})
      .finally(() => !cancelled && setLooking(false));
    return () => {
      cancelled = true;
    };
  }, [lat, lng, place]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const r = await fetch("/api/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name, address, website, industry, lat, lng,
          google_place_id: place?.placeId ?? null,
          company_url_confirm: honeypot,
        }),
      });
      const d = await r.json();
      if (r.ok) onAdded(d as Company);
      else setError({ message: d.error ?? "Couldn't add the company.", existingId: d.id });
    } catch (err) {
      setError({ message: String(err) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="panel">
      <button className="back" onClick={onCancel}>← Cancel</button>
      <h2>{place ? `Add ${place.name}` : "Add a company here"}</h2>
      <p className="meta">
        {looking
          ? "Looking up this spot…"
          : place
            ? "Details from Google Maps. Check them, then we'll find their careers page and open roles."
            : "We'll find their careers page and pull in open roles."}
      </p>

      <form className="add-form" onSubmit={submit}>
        <label>
          Company name *
          <input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Acme Robotics" />
        </label>
        <label>
          Website or careers page
          <input type="text" inputMode="url" maxLength={500} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="acme.com/careers" />
          <small>Optional, but needed to find their jobs.</small>
        </label>
        <label>
          Address
          <input maxLength={200} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, city, state" />
        </label>
        <label>
          Industry
          <input maxLength={60} value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="e.g. Healthcare" />
        </label>
        {/* Honeypot for bots: hidden from people and screen readers. */}
        <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />

        {error && (
          <p className="error">
            {error.message}{" "}
            {error.existingId && (
              <button type="button" className="link" onClick={() => onExisting(error.existingId!)}>View it</button>
            )}
          </p>
        )}
        <button className="primary" type="submit" disabled={submitting || looking}>
          {submitting ? "Adding…" : "Add company"}
        </button>
      </form>
    </section>
  );
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
