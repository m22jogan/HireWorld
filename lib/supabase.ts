import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Accepts both the classic key names and the newer publishable/secret names
// that the Vercel <-> Supabase integration may create.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const anon =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;

export const supabaseEnabled = Boolean(url && anon);

/** Read-only client (respects Row Level Security). */
export function readClient(): SupabaseClient | null {
  return url && anon ? createClient(url, anon, { auth: { persistSession: false } }) : null;
}

/** Privileged client for server-side writes (sync job). */
export function adminClient(): SupabaseClient | null {
  return url && service ? createClient(url, service, { auth: { persistSession: false } }) : null;
}
