import { geoAlbersUsa, geoPath } from "d3-geo";
import { feature, mesh } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import states from "us-atlas/states-albers-10m.json";
import type { Company } from "@/lib/types";
import LandingMapView, { type Hub } from "./LandingMapView";

// us-atlas's "albers" files are already projected into a 975×610 frame with
// this projection, so company coordinates use the same one to line up.
const W = 975;
const H = 610;
const project = geoAlbersUsa().scale(1300).translate([W / 2, H / 2]);

const topo = states as unknown as Topology<{ states: GeometryCollection; nation: GeometryCollection }>;
const path = geoPath().digits(1);
const LAND = path(feature(topo, topo.objects.nation)) ?? "";
const BORDERS = path(mesh(topo, topo.objects.states, (a, b) => a !== b)) ?? "";

/** "200 Innovation Way, Akron, OH 44316" -> "Akron, OH" */
function cityOf(address: string | null) {
  const parts = (address ?? "").split(",").map((p) => p.trim());
  if (parts.length < 2) return null;
  const state = parts[parts.length - 1].split(" ")[0];
  return `${parts[parts.length - 2]}, ${state}`;
}

/** Companies within a few pixels of each other share one dot (e.g. the Bay Area). */
function toHubs(companies: Company[]): Hub[] {
  const placed = companies
    .filter((c) => c.lat != null && c.lng != null && (c.job_count ?? 0) > 0)
    .map((c) => ({ c, xy: project([c.lng!, c.lat!]) }))
    .filter((p): p is { c: Company; xy: [number, number] } => p.xy != null)
    .sort((a, b) => (b.c.job_count ?? 0) - (a.c.job_count ?? 0));

  const hubs: Hub[] = [];
  for (const { c, xy } of placed) {
    const jobs = c.job_count ?? 0;
    const near = hubs.find((h) => Math.hypot(h.x - xy[0], h.y - xy[1]) < 16);
    const entry = { id: c.id, name: c.name, industry: c.industry, jobs };
    if (near) {
      near.companies.push(entry);
      near.jobs += jobs;
    } else {
      hubs.push({ x: xy[0], y: xy[1], city: cityOf(c.address) ?? c.name, jobs, companies: [entry] });
    }
  }
  return hubs.map((h) => ({ ...h, x: Math.round(h.x * 10) / 10, y: Math.round(h.y * 10) / 10 }));
}

export default function LandingMap({ companies }: { companies: Company[] }) {
  const hubs = toHubs(companies);
  return (
    <LandingMapView width={W} height={H} hubs={hubs}>
      <defs>
        <linearGradient id="lmap-land" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--map-land-top)" />
          <stop offset="100%" stopColor="var(--map-land-bottom)" />
        </linearGradient>
      </defs>
      <path d={LAND} className="lmap-land" />
      <path d={BORDERS} className="lmap-borders" />
    </LandingMapView>
  );
}
