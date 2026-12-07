"use client";

import L from "leaflet";
import { useEffect } from "react";
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { Company } from "@/lib/types";

function pin(company: Company, selected: boolean) {
  const label = company.name.slice(0, 1).toUpperCase();
  return L.divIcon({
    className: "",
    html: `<div class="pin${selected ? " pin--selected" : ""}"><span>${label}</span></div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
  });
}

function FlyToSelected({ company }: { company: Company | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (company) map.flyTo([company.lat, company.lng], Math.max(map.getZoom(), 13));
  }, [company, map]);
  return null;
}

function FitToCompanies({ companies }: { companies: Company[] }) {
  const map = useMap();
  useEffect(() => {
    if (companies.length === 0) return;
    map.fitBounds(
      L.latLngBounds(companies.map((c) => [c.lat, c.lng] as [number, number])),
      { padding: [40, 40], maxZoom: 13 }
    );
  }, [companies, map]);
  return null;
}

export default function CompanyMap({
  companies,
  selectedId,
  onSelect,
}: {
  companies: Company[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <MapContainer center={[39.5, -98.35]} zoom={4} style={{ height: "100%", width: "100%" }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitToCompanies companies={companies} />
      <FlyToSelected company={companies.find((c) => c.id === selectedId)} />
      {companies.map((c) => (
        <Marker
          key={c.id}
          position={[c.lat, c.lng]}
          icon={pin(c, c.id === selectedId)}
          eventHandlers={{ click: () => onSelect(c.id) }}
        >
          <Tooltip direction="top" offset={[0, -30]}>
            {c.name}
            {typeof c.job_count === "number" ? ` · ${c.job_count} open roles` : ""}
          </Tooltip>
        </Marker>
      ))}
    </MapContainer>
  );
}
