# HireWorld 🌎

A map of companies. Click a company to see the positions it has open right now.

Built with **Next.js**, **Leaflet + OpenStreetMap** (no map API key needed) and **Supabase**.

## How job data works

Rather than scraping career pages (which breaks often and can violate site terms), HireWorld reads
the **public job-board APIs** that most companies' applicant-tracking systems publish:

| Provider   | Endpoint |
|------------|----------|
| Greenhouse | `boards-api.greenhouse.io/v1/boards/{slug}/jobs` |
| Lever      | `api.lever.co/v0/postings/{slug}?mode=json` |
| Ashby      | `api.ashbyhq.com/posting-api/job-board/{slug}` |
| Workday    | `{tenant}.wdN.myworkdayjobs.com/wday/cxs/{tenant}/{Site}/jobs` (the JSON feed behind every Workday careers site) |

Each company row stores its provider and board slug, e.g. `greenhouse` / `stripe`, or for Workday
`workday` / `goodyear.wd1/GoodyearCareers` (from `goodyear.wd1.myworkdayjobs.com/GoodyearCareers`).
`location_filter` (e.g. `Akron`) keeps only local roles for companies that hire nationally.

**You usually don't need to look these up.** Add a company with `ats_provider = 'manual'` and its careers
page as `website`; the sync job scans that page for a Workday/Greenhouse/Lever/Ashby link and connects it
automatically. Leave `lat`/`lng` empty and it geocodes the `address` too (OpenStreetMap Nominatim).

- **`/api/sync`** runs daily (Vercel Cron) and copies every company's openings into the `jobs` table,
  removing roles that were taken down.
- If a company has nothing synced yet, the app falls back to a live, hour-cached call to its job board.
- Companies that stay `manual` (no supported board found) appear on the map with a link to their careers site.
  The sync response lists them so you can set `ats_provider`/`ats_slug` by hand.

## Adding companies from the map

Anyone can click an empty spot on the map to add a missing company. The app looks the spot up on
OpenStreetMap to pre-fill the name, address and website, then saves the company (`source = 'user'`) and, in
the background, searches its website for a Workday/Greenhouse/Lever/Ashby board and pulls openings. If none
is found, the company's panel asks for a careers-page link and retries.

Safeguards: input validation, a hidden honeypot field, duplicate detection (same name within ~1 km), a cap
of 30 map additions per hour, and server-side URL fetching restricted to public hosts. User-added rows can
be reviewed or deleted in Supabase (`select * from companies where source = 'user'`).

## Run locally

```bash
npm install
npm run dev
```

With no environment variables set, the app runs on the Akron sample companies in `lib/seed.ts` and loads jobs live.

## Connect Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In the SQL editor, run `supabase/schema.sql`, then `supabase/seed.sql`.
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
