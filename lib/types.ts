/** "manual" (no job board connected) or a connector id from lib/ats/providers.ts, e.g. "workday", "icims". */
export type AtsProvider = string;

export type DiscoveryStatus = "pending" | "connected" | "no_board" | "error";

export interface Company {
  id: string;
  name: string;
  website: string | null;
  logo_url: string | null;
  industry: string | null;
  address: string | null;
  /** null until geocoded from `address` by the sync job */
  lat: number | null;
  lng: number | null;
  ats_provider: AtsProvider;
  /**
   * Board identifier for the provider:
   *  greenhouse/lever/ashby: the board slug, e.g. "stripe"
   *  workday: "<tenant>.<wdN>/<Site>", e.g. "goodyear.wd1/GoodyearCareers"
   *  others: see the connector's comment in lib/ats/providers.ts
   */
  ats_slug: string | null;
  /** Only keep roles whose location contains this text (e.g. "Akron"). */
  location_filter: string | null;
  /** 'seed' (added by admin) or 'user' (added from the map). */
  source?: "seed" | "user";
  /** Progress of finding the company's job board. */
  discovery_status?: DiscoveryStatus | null;
  discovery_note?: string | null;
  job_count?: number;
  /** Google Maps place ID when the company was added from Google Maps. */
  google_place_id?: string | null;
  /** Where lat/lng came from: 'google' values must be refreshed within 30 days. */
  coords_source?: "google" | "osm" | "user" | "seed" | null;
  coords_updated_at?: string | null;
  /** Added by the API for display: the ATS's name and public job-board URL. */
  ats_label?: string | null;
  board_url?: string | null;
}

export interface Job {
  id: string;
  company_id: string;
  external_id: string;
  title: string;
  department: string | null;
  location: string | null;
  remote: boolean;
  url: string;
  posted_at: string | null;
}
