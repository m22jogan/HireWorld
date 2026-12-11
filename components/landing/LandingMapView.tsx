"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";

export type Hub = {
  x: number;
  y: number;
  city: string;
  jobs: number;
  companies: { id: string; name: string; industry: string | null; jobs: number }[];
};

const fmt = (n: number) => n.toLocaleString("en-US");
const hubName = (h: Hub) => (h.companies.length > 1 ? h.city : h.companies[0].name);
const hubSummary = (h: Hub) =>
  `${hubName(h)}: ${fmt(h.jobs)} open roles${h.companies.length > 1 ? ` at ${h.companies.length} employers` : ""}`;

// Room around the 975×610 frame so labels near the edges (San Francisco,
// Boston) aren't clipped.
const PAD_X = 40;
const PAD_Y = 12;

export default function LandingMapView({
  width,
  height,
  hubs,
  children,
}: {
  width: number;
  height: number;
  hubs: Hub[];
  /** The static land and border paths, rendered on the server. */
  children: React.ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  const hubRefs = useRef<(SVGGElement | null)[]>([]);
  const cardRef = useRef<HTMLDivElement>(null);
  const focusCard = useRef(false);

  const max = Math.max(1, ...hubs.map((h) => h.jobs));
  const radius = (jobs: number) => 4 + 14 * Math.sqrt(jobs / max);
  const ranked = [...hubs.keys()].sort((a, b) => hubs[b].jobs - hubs[a].jobs);
  // Name the busiest hubs on the map itself; the rest show on hover or focus.
  const labelled = new Set(ranked.slice(0, 7));
  const hub = active != null ? hubs[active] : null;

  // Opened from the keyboard: move focus into the card's company links.
  useEffect(() => {
    if (active != null && focusCard.current) {
      focusCard.current = false;
      cardRef.current?.querySelector("a")?.focus();
    }
  }, [active]);

  const close = (returnFocus: boolean) => {
    const i = active;
    setActive(null);
    if (returnFocus && i != null) hubRefs.current[i]?.focus();
  };

  const onHubKey = (i: number) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      focusCard.current = true;
      setActive(i);
    } else if (e.key === "Escape") {
      setActive(null);
    }
  };

  const vbW = width + PAD_X * 2;
  const vbH = height + PAD_Y * 2;
  // Card position as a share of the map, read by CSS (phones ignore it and
  // show the card as a sheet along the bottom of the map instead).
  const cardStyle = hub
    ? ({
        "--card-x": `${((hub.x + PAD_X) / vbW) * 100}%`,
        "--card-y": `${((hub.y + PAD_Y) / vbH) * 100}%`,
        "--card-tx": hub.x > width * 0.62 ? "-100%" : "0%",
        "--card-ty": hub.y > height * 0.55 ? "-100%" : "0%",
      } as CSSProperties)
    : undefined;

  return (
    <>
      <div
        className="lmap"
        onMouseLeave={() => {
          if (!cardRef.current?.contains(document.activeElement)) setActive(null);
        }}
      >
        <svg viewBox={`${-PAD_X} ${-PAD_Y} ${vbW} ${vbH}`} role="group" aria-label="Map of employers hiring across the United States">
          <defs>
            <radialGradient id="lmap-glow">
              <stop offset="0%" stopColor="var(--map-glow)" stopOpacity="0.55" />
              <stop offset="100%" stopColor="var(--map-glow)" stopOpacity="0" />
            </radialGradient>
          </defs>
          {children}

          {hubs.map((h, i) => {
            const r = radius(h.jobs);
            return (
              <g
                key={i}
                ref={(el) => {
                  hubRefs.current[i] = el;
                }}
                className={`lmap-hub${active === i ? " is-active" : ""}`}
                transform={`translate(${h.x} ${h.y})`}
                style={{ animationDelay: `${(i % 9) * 0.35}s` }}
                role="button"
                tabIndex={0}
                aria-label={hubSummary(h)}
                aria-expanded={active === i}
                aria-controls="lmap-card"
                onMouseEnter={() => setActive(i)}
                onClick={() => setActive(active === i ? null : i)}
                onKeyDown={onHubKey(i)}
              >
                <circle r={r * 3} fill="url(#lmap-glow)" className="lmap-halo" />
                <circle r={r} className="lmap-pulse" />
                <circle r={r + 5} className="lmap-focus" />
                <circle r={r} className="lmap-dot" />
                {/* Larger invisible target so small dots are easy to hover/tap. */}
                <circle r={Math.max(r + 8, 18)} className="lmap-hit" />
                {labelled.has(i) && (
                  <text y={-r - 8} className="lmap-label" aria-hidden>
                    {hubName(h)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {hub && (
          <div
            id="lmap-card"
            ref={cardRef}
            className="lmap-card"
            style={cardStyle}
            role="dialog"
            aria-label={hubName(hub)}
            onKeyDown={(e) => e.key === "Escape" && close(true)}
          >
            <div className="lmap-card-head">
              <strong>{hubName(hub)}</strong>
              <span>{fmt(hub.jobs)} open roles</span>
              <button type="button" className="lmap-card-close" aria-label="Close" onClick={() => close(true)}>
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
                  <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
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
            {hub.companies.length > 8 && (
              <p>
                <Link href="/map">+ {hub.companies.length - 8} more on the map</Link>
              </p>
            )}
          </div>
        )}
      </div>

      {/* Phones: the map is too small to tap precisely, so list the cities too. */}
      <ol className="lmap-cities" aria-label="Top hiring cities">
        {ranked.slice(0, 6).map((i) => {
          const h = hubs[i];
          return (
            <li key={i}>
              <button
                type="button"
                aria-expanded={active === i}
                aria-controls="lmap-card"
                onClick={() => setActive(active === i ? null : i)}
              >
                <span>{hubName(h)}</span>
                <em>{fmt(h.jobs)} roles</em>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
