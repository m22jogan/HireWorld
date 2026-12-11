"use client";

import Link from "next/link";
import { useState } from "react";

export type Hub = {
  x: number;
  y: number;
  city: string;
  jobs: number;
  companies: { id: string; name: string; industry: string | null; jobs: number }[];
};

const fmt = (n: number) => n.toLocaleString("en-US");

export default function LandingMapView({
  width,
  height,
  land,
  borders,
  hubs,
}: {
  width: number;
  height: number;
  land: string;
  borders: string;
  hubs: Hub[];
}) {
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...hubs.map((h) => h.jobs));
  const radius = (jobs: number) => 4 + 14 * Math.sqrt(jobs / max);
  // Name the busiest hubs on the map itself; the rest show on hover.
  const labelled = new Set(
    [...hubs.keys()].sort((a, b) => hubs[b].jobs - hubs[a].jobs).slice(0, 7)
  );
  const hub = active != null ? hubs[active] : null;

  return (
    <div className="lmap" onMouseLeave={() => setActive(null)}>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Map of employers hiring across the United States">
        <defs>
          <radialGradient id="lmap-glow">
            <stop offset="0%" stopColor="#7fb0ff" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#7fb0ff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="lmap-land" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b2a4a" />
            <stop offset="100%" stopColor="#142038" />
          </linearGradient>
        </defs>
        <path d={land} className="lmap-land" />
        <path d={borders} className="lmap-borders" />

        {hubs.map((h, i) => {
          const r = radius(h.jobs);
          return (
            <g
              key={i}
              className={`lmap-hub${active === i ? " is-active" : ""}`}
              transform={`translate(${h.x} ${h.y})`}
              style={{ animationDelay: `${(i % 9) * 0.35}s` }}
              onMouseEnter={() => setActive(i)}
              onClick={() => setActive(active === i ? null : i)}
            >
              <circle r={r * 3} fill="url(#lmap-glow)" className="lmap-halo" />
              <circle r={r} className="lmap-pulse" />
              <circle r={r} className="lmap-dot" />
              {/* Larger invisible target so small dots are easy to hover/tap. */}
              <circle r={Math.max(r + 6, 14)} fill="transparent" />
              {labelled.has(i) && (
                <text y={-r - 8} className="lmap-label">
                  {h.companies.length > 1 ? h.city : h.companies[0].name}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hub && (
        <div
          className="lmap-card"
          style={{
            left: `${(hub.x / width) * 100}%`,
            top: `${(hub.y / height) * 100}%`,
            transform: `translate(${hub.x > width * 0.66 ? "-100%" : "0"}, ${hub.y > height * 0.55 ? "-100%" : "0"})`,
          }}
        >
          <div className="lmap-card-head">
            <strong>{hub.companies.length > 1 ? hub.city : hub.companies[0].name}</strong>
            <span>{fmt(hub.jobs)} open roles</span>
          </div>
          <ul>
            {hub.companies.slice(0, 8).map((c) => (
              <li key={c.id}>
                <Link href={`/map?company=${encodeURIComponent(c.id)}`}>
                  <span>{c.name}</span>
                  <em>{fmt(c.jobs)}</em>
                </Link>
              </li>
            ))}
          </ul>
          {hub.companies.length > 8 && <p><Link href="/map">+ {hub.companies.length - 8} more on the map</Link></p>}
        </div>
      )}
    </div>
  );
}
