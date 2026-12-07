"use client";

import { useEffect, useState } from "react";
import type { Company } from "@/lib/types";

/**
 * While a company's job-board search is running (discovery_status = 'pending'),
 * polls it every few seconds and calls onDone once it finishes.
 */
export function useDiscovery(company: Company | null, onDone: (c: Company) => void) {
  const [current, setCurrent] = useState(company);
  useEffect(() => setCurrent(company), [company]);

  const pending = current?.discovery_status === "pending";
  const id = current?.id;

  useEffect(() => {
    if (!pending || !id) return;
    let stopped = false;
    const started = Date.now();
    const tick = async () => {
      if (stopped) return;
      try {
        const r = await fetch(`/api/companies/${encodeURIComponent(id)}`, { cache: "no-store" });
        const c = (await r.json()) as Company;
        if (!stopped && r.ok && c.discovery_status !== "pending") {
          setCurrent(c);
          onDone(c);
          return;
        }
      } catch {
        // keep polling
      }
      if (Date.now() - started < 120_000) setTimeout(tick, 3000);
    };
    const t = setTimeout(tick, 2500);
    return () => {
      stopped = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, id]);

  return current;
}
