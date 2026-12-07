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

Each company row stores its provider and board slug (e.g. `boards.greenhouse.io/stripe` → `greenhouse` / `stripe`).

- **`/api/sync`** runs daily (Vercel Cron) and copies every company's openings into the `jobs` table,
  removing roles that were taken down.
- If a company has nothing synced yet, the app falls back to a live, hour-cached call to its job board.
- Companies with `ats_provider = 'manual'` are shown on the map without open roles (room to add a
  manual-entry or employer-submission flow later).

## Run locally

```bash
npm install
npm run dev
```

With no environment variables set, the app runs on the 7 sample companies in `lib/seed.ts` and loads jobs live.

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
insert into companies (name, website, industry, address, lat, lng, ats_provider, ats_slug)
values ('Acme', 'https://acme.com/careers', 'Robotics', '1 Main St, Austin, TX', 30.2672, -97.7431, 'greenhouse', 'acme');
```

## Deploy

Import the repo into [Vercel](https://vercel.com), add the same env vars, and the cron in `vercel.json`
keeps listings fresh daily.
