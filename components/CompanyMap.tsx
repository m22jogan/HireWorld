"use client";

import { AdvancedMarker, Map, useMap, type MapMouseEvent } from "@vis.gl/react-google-maps";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Company } from "@/lib/types";

type Placed = Company & { lat: number; lng: number };
export type LatLng = { lat: number; lng: number };

// Before companies load (or with none), show the continental US.
const US_CENTER = { lat: 39.5, lng: -98.35 };
// A Map ID is needed for custom (Advanced) markers. DEMO_MAP_ID works for
// development; create your own in Google Cloud for production styling.
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";

function Pin({ label, variant }: { label: string; variant?: "selected" | "draft" }) {
  return (
    <div className={`pin${variant ? ` pin--${variant}` : ""}`}>
      <span>{label}</span>
    </div>
  );
}

function FitToCompanies({ companies, hold }: { companies: Placed[]; hold: boolean }) {
  const map = useMap();
  const key = companies.map((c) => c.id).join(",");
  useEffect(() => {
    // With a company selected (e.g. arriving from /map?company=), stay on it.
    if (!map || companies.length === 0 || hold) return;
    if (companies.length === 1) {
      map.panTo(companies[0]);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    companies.forEach((c) => bounds.extend(c));
    map.fitBounds(bounds, 48);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

function PanTo({ target }: { target: LatLng | null }) {
  const map = useMap();
  // Depend on the coordinates, not the object, so re-renders don't snap the
  // map back after the visitor pans away.
  const lat = target?.lat;
  const lng = target?.lng;
  useEffect(() => {
    if (!map || lat == null || lng == null) return;
    map.panTo({ lat, lng });
    if ((map.getZoom() ?? 0) < 13) map.setZoom(13);
  }, [map, lat, lng]);
  return null;
}

export default function CompanyMap({
  companies: all,
  selectedId,
  onSelect,
  draft,
  onMapClick,
  onPlaceClick,
  autoLocate,
}: {
  companies: Company[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  draft: LatLng | null;
  /** Click on an empty spot. */
  onMapClick: (pos: LatLng) => void;
  /** Click on one of Google's business icons. */
  onPlaceClick: (placeId: string) => void;
  /** Centre on the visitor's location once the map is ready (from the landing page's "near me"). */
  autoLocate?: boolean;
}) {
  const companies = all.filter((c): c is Placed => c.lat != null && c.lng != null);
  const selected = companies.find((c) => c.id === selectedId) ?? null;

  function handleClick(e: MapMouseEvent) {
    if (e.detail.placeId) {
      e.stop(); // suppress Google's default info window
      onPlaceClick(e.detail.placeId);
    } else if (e.detail.latLng) {
      onMapClick(e.detail.latLng);
    }
  }

  return (
    <>
    <Map
      mapId={MAP_ID}
      defaultCenter={US_CENTER}
      defaultZoom={4}
      gestureHandling="greedy"
      mapTypeControl={false}
      streetViewControl={false}
      fullscreenControl={false}
      clickableIcons
      onClick={handleClick}
      style={{ width: "100%", height: "100%" }}
    >
      <FitToCompanies companies={companies} hold={selected != null} />
      <PanTo target={draft ?? (selected ? { lat: selected.lat, lng: selected.lng } : null)} />

      {companies.map((c) => (
        <AdvancedMarker
          key={c.id}
          position={c}
          title={`${c.name}${c.job_count ? ` · ${c.job_count} open role${c.job_count === 1 ? "" : "s"}` : ""}`}
          zIndex={c.id === selectedId ? 1000 : undefined}
          onClick={() => onSelect(c.id)}
        >
          <Pin
            label={c.name.slice(0, 1).toUpperCase().replace(/[^A-Z0-9]/, "•")}
            variant={c.id === selectedId ? "selected" : undefined}
          />
        </AdvancedMarker>
      ))}

      {draft && (
        <AdvancedMarker position={draft} title="Add a company here" zIndex={1001}>
          <Pin label="+" variant="draft" />
        </AdvancedMarker>
      )}
    </Map>
    <NearMe auto={autoLocate} />
    </>
  );
}

/** "Near me" button: centres the map on the visitor's location (asks the browser first). */
function NearMe({ auto }: { auto?: boolean }) {
  const map = useMap();
  const [state, setState] = useState<"idle" | "locating" | "denied">("idle");
  const locate = useCallback(() => {
    if (!map || !navigator.geolocation) return setState("denied");
    setState("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        map.panTo({ lat: coords.latitude, lng: coords.longitude });
        map.setZoom(11);
        setState("idle");
      },
      () => setState("denied"),
      { timeout: 10_000, maximumAge: 600_000 }
    );
  }, [map]);
  const asked = useRef(false);
  useEffect(() => {
    if (auto && map && !asked.current) {
      asked.current = true;
      // Let the initial fit-to-companies run first, then move to the visitor.
      setTimeout(locate, 600);
    }
  }, [auto, map, locate]);
  return (
    <button className="near-me" onClick={locate} disabled={state === "locating"} title="Show companies near my location">
      {state === "locating" ? "Locating…" : state === "denied" ? "Location unavailable" : "◎ Near me"}
    </button>
  );
}
