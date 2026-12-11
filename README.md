# HireWorld 🌎

A map of companies. Click a company to see the positions it has open right now.

Built with **Next.js**, **Google Maps** (map + Places search) and **Supabase**.

## How job data works

HireWorld reads jobs from the **applicant-tracking system (ATS)** each company uses. `lib/ats/providers.ts`
has one connector per ATS (~50, including Workday, iCIMS, SuccessFactors, Oracle, Taleo, UKG, ADP,
SmartRecruiters, Dayforce, Paylocity, Paycom, BambooHR, Greenhouse, Lever, Ashby, NEOGOV, PeopleAdmin,
AppliTrack…). Each connector knows how to:

1. **recognise** the ATS from a link on a company's careers page, and
2. **read** its open jobs, preferring the vendor's public JSON feed and otherwise reading the public
   listing page (schema.org `JobPosting` data, RSS/Atom feeds, or job-detail links).

Some vendors (marked `limited`) build their listings with JavaScript, so their jobs may not be readable;
those companies still get a "View openings" link to their job board.

Each company row stores `ats_provider` (the connector id) and `ats_slug` (the board identifier, e.g.
`goodyear.wd1/GoodyearCareers` for Workday). `location_filter` (e.g. `Akron`) keeps only local roles.

**You usually don't need to look these up.** Add a company with `ats_provider = 'manual'` and its careers
page as `website`; the sync job scans that page for a Workday/Greenhouse/Lever/Ashby link and connects it
automatically. Leave `lat`/`lng` empty and it geocodes the `address` too (OpenStreetMap Nominatim).

- **`/api/sync`** runs daily (Vercel Cron) and copies every company's openings into the `jobs` table,
  removing roles that were taken down.
- If a company has nothing synced yet, the app falls back to a live, hour-cached call to its job board.
- Companies that stay `manual` (no supported board found) appear on the map with a link to their careers site.
  The sync response lists them so you can set `ats_provider`/`ats_slug` by hand.

## Adding companies from the map

The sidebar search filters companies already on HireWorld and, below them, shows matching businesses from
Google Maps. Picking one (or clicking a business icon on the map) opens a pre-filled form with its exact
location, address and website. Clicking an empty spot drops a pin and pre-fills from OpenStreetMap instead.
After saving (`source = 'user'`), the server looks for the company's job board in the background and pulls
openings. If none is found, the company's panel asks for a careers-page link and retries.

Google's terms allow keeping a place ID indefinitely but coordinates for at most 30 days, so the daily sync
refreshes Google-sourced locations: from Google if `GOOGLE_MAPS_SERVER_KEY` is set, otherwise by geocoding
the address with OpenStreetMap.

Safeguards: input validation, a hidden honeypot field, duplicate detection (same name within ~1 km), a cap
of 30 map additions per hour, and server-side URL fetching restricted to public hosts. User-added rows can
be reviewed or deleted in Supabase (`select * from companies where source = 'user'`).

## Run locally

```bash
npm install
npm run dev
```

With no environment variables set, the app runs on the Akron sample companies in `lib/seed.ts` and loads jobs live.

## Accounts (Sign in with Google)

Signed-in users can star jobs, save searches (search text + "remote only") and upload resumes. Auth is
Supabase Auth with the Google provider. `saved_jobs`, `saved_searches` and `resumes` rows are protected by
Row Level Security (each user sees only their own). Resume files go in a private `resumes` storage bucket under
a folder per user (PDF/Word, 5 MB max) and are opened with 60-second signed links.

Setup: create a Google OAuth client (Web application) in the same Google Cloud project with redirect URI
`https://<project-ref>.supabase.co/auth/v1/callback`; enable the Google provider in Supabase → Authentication
with that client ID/secret; add `https://<your-site>/auth/callback` (and `http://localhost:3000/auth/callback`)
to Supabase → Authentication → URL Configuration → Redirect URLs.

## Google Maps setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project and enable billing.
2. Enable **Maps JavaScript API** and **Places API (New)**.
3. Create an API key, restrict it to **HTTP referrers** (your Vercel domains, plus `localhost:3000/*`) and to
   those two APIs. Set it as `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`.
4. Optional: a second key restricted to **Places API (New)** only, as `GOOGLE_MAPS_SERVER_KEY`, for the daily
   location refresh. Optional: your own Map ID as `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`.

## Connect Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run `supabase/schema.sql`, then `supabase/seed.sql` (Akron employers) and optionally `supabase/seed-national.sql` (40 well-known employers across the US, shown on the landing map).
3. Copy `.env.example` to `.env.local` and fill in the URL, anon key, service-role key and a `CRON_SECRET`.
4. Populate jobs once:
   ```bash
   curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/sync
   ```

## Add a company

```sql
insert into companies (name, website, industry, address)
values ('Acme', 'https://acme.com/careers', 'Robotics', '1 S Main St, Akron, OH 44308');
```

The next sync places it on the map and connects its job board if it can find one.

## Deploy

Import the repo into [Vercel](https://vercel.com), add the same env vars plus `CRON_SECRET`, and the cron in
`vercel.json` keeps listings fresh daily. To run a sync immediately: Vercel → project → Settings → Cron Jobs → **Run**.
