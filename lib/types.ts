export type AtsProvider = "greenhouse" | "lever" | "ashby" | "workday" | "manual";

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
   */
  ats_slug: string | null;
  /** Only keep roles whose location contains this text (e.g. "Akron"). */
  location_filter: string | null;
  job_count?: number;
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
