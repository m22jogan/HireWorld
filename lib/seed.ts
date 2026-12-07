import type { Company } from "./types";

// Sample companies used when Supabase isn't configured. Their open roles are
// fetched live from each company's public job-board API.
export const SEED_COMPANIES: Company[] = [
  { id: "airbnb", name: "Airbnb", website: "https://careers.airbnb.com", logo_url: null, industry: "Travel", address: "888 Brannan St, San Francisco, CA", lat: 37.7718, lng: -122.4036, ats_provider: "greenhouse", ats_slug: "airbnb" },
  { id: "stripe", name: "Stripe", website: "https://stripe.com/jobs", logo_url: null, industry: "Fintech", address: "354 Oyster Point Blvd, South San Francisco, CA", lat: 37.664, lng: -122.39, ats_provider: "greenhouse", ats_slug: "stripe" },
  { id: "figma", name: "Figma", website: "https://www.figma.com/careers", logo_url: null, industry: "Design Software", address: "760 Market St, San Francisco, CA", lat: 37.7873, lng: -122.4039, ats_provider: "greenhouse", ats_slug: "figma" },
  { id: "discord", name: "Discord", website: "https://discord.com/careers", logo_url: null, industry: "Social", address: "444 De Haro St, San Francisco, CA", lat: 37.7633, lng: -122.4019, ats_provider: "greenhouse", ats_slug: "discord" },
  { id: "openai", name: "OpenAI", website: "https://openai.com/careers", logo_url: null, industry: "AI", address: "1455 3rd St, San Francisco, CA", lat: 37.768, lng: -122.3893, ats_provider: "ashby", ats_slug: "openai" },
  { id: "ramp", name: "Ramp", website: "https://ramp.com/careers", logo_url: null, industry: "Fintech", address: "28 W 23rd St, New York, NY", lat: 40.742, lng: -73.9918, ats_provider: "ashby", ats_slug: "ramp" },
  { id: "palantir", name: "Palantir", website: "https://www.palantir.com/careers", logo_url: null, industry: "Software", address: "1200 17th St, Denver, CO", lat: 39.7516, lng: -104.9985, ats_provider: "lever", ats_slug: "palantir" },
];
