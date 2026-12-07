"use client";

import { AdvancedMarker, Map, useMap, type MapMouseEvent } from "@vis.gl/react-google-maps";
import { useEffect } from "react";
import type { Company } from "@/lib/types";

type Placed = Company & { lat: number; lng: number };
export type LatLng = { lat: number; lng: number };

const AKRON = { lat: 41.0814, lng: -81.519 };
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

function FitToCompanies({ companies }: { companies: Placed[] }) {
  const map = useMap();
  const key = companies.map((c) => c.id).join(",");
  useEffect(() => {
    if (!map || companies.length === 0) return;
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
  useEffect(() => {
    if (!map || !target) return;
    map.panTo(target);
    if ((map.getZoom() ?? 0) < 15) map.setZoom(15);
  }, [map, target]);
  return null;
}

export default function CompanyMap({
  companies: all,
  selectedId,
  onSelect,
  draft,
  onMapClick,
  onPlaceClick,
}: {
  companies: Company[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  draft: LatLng | null;
  /** Click on an empty spot. */
  onMapClick: (pos: LatLng) => void;
  /** Click on one of Google's business icons. */
  onPlaceClick: (placeId: string) => void;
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
    <Map
      mapId={MAP_ID}
      defaultCenter={AKRON}
      defaultZoom={12}
      gestureHandling="greedy"
      mapTypeControl={false}
      streetViewControl={false}
      fullscreenControl={false}
      clickableIcons
      onClick={handleClick}
      style={{ width: "100%", height: "100%" }}
    >
      <FitToCompanies companies={companies} />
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
  );
}
