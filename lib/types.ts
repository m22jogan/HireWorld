export type AtsProvider = "greenhouse" | "lever" | "ashby" | "manual";

export interface Company {
  id: string;
  name: string;
  website: string | null;
  logo_url: string | null;
  industry: string | null;
  address: string | null;
  lat: number;
  lng: number;
  ats_provider: AtsProvider;
  ats_slug: string | null;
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
