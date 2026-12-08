import type { Company } from "./types";

// Used when Supabase isn't configured. Keep in sync with supabase/seed.sql.
// Coordinates are approximate. Companies marked "manual" are auto-detected
// (Workday/Greenhouse/Lever/Ashby) from their careers page by /api/sync.
const c = (
  id: string, name: string, industry: string, address: string, lat: number, lng: number,
  website: string, ats_provider: Company["ats_provider"] = "manual", ats_slug: string | null = null,
  location_filter: string | null = null
): Company => ({ id, name, industry, address, lat, lng, website, ats_provider, ats_slug, location_filter, logo_url: null });

export const SEED_COMPANIES: Company[] = [
  c("goodyear", "Goodyear Tire & Rubber", "Manufacturing", "200 Innovation Way, Akron, OH 44316", 41.0447, -81.4870, "https://jobs.goodyear.com", "workday", "goodyear.wd1/GoodyearCareers", "Akron"),
  c("firstenergy", "FirstEnergy", "Utilities", "76 S Main St, Akron, OH 44308", 41.0828, -81.5185, "https://firstenergycorp.com/careers.html", "manual", null, "Akron"),
  c("signet", "Signet Jewelers", "Retail", "375 Ghent Rd, Akron, OH 44333", 41.1307, -81.6185, "https://www.signetjewelers.com/careers/", "manual", null, "Akron"),
  c("gojo", "GOJO Industries", "Manufacturing", "1 GOJO Plaza, Akron, OH 44311", 41.0705, -81.5197, "https://gojo.com/en/Top-Level-Pages/Careers/working-at-gojo"),
  c("summa", "Summa Health", "Healthcare", "141 N Forge St, Akron, OH 44304", 41.0810, -81.5080, "https://www.summahealth.org/careers/jobs-at-summa"),
  c("akron-childrens", "Akron Children's Hospital", "Healthcare", "1 Perkins Square, Akron, OH 44308", 41.0800, -81.5260, "https://www.akronchildrens.org/careers"),
  c("akron-general", "Cleveland Clinic Akron General", "Healthcare", "1 Akron General Ave, Akron, OH 44307", 41.0745, -81.5370, "https://jobs.clevelandclinic.org", "manual", null, "Akron"),
  c("uakron", "The University of Akron", "Education", "302 E Buchtel Ave, Akron, OH 44325", 41.0760, -81.5110, "https://www.uakron.edu/hr/job-openings/"),
  c("babcock", "Babcock & Wilcox", "Energy", "1200 E Market St, Akron, OH 44305", 41.0742, -81.4935, "https://www.babcock.com/careers", "manual", null, "Akron"),
  c("eaton", "Eaton", "Manufacturing", "1000 Eaton Blvd, Cleveland, OH 44122", 41.4602, -81.4906, "https://www.eaton.com/us/en-us/company/careers.html", "eightfold", "eaton?location=Cleveland%2C+Ohio%2C+US&filter_distance=80&filter_include_remote=1"),
  c("myers", "Myers Industries", "Manufacturing", "1293 S Main St, Akron, OH 44301", 41.0560, -81.5240, "https://myersindustries.com/careers/", "manual", null, "Akron"),
];
