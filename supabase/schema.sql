-- HireWorld schema. Run in the Supabase SQL editor. Safe to re-run.

create extension if not exists pgcrypto;

create table if not exists public.companies (
  id              text primary key default gen_random_uuid()::text,
  name            text not null,
  website         text,
  logo_url        text,
  industry        text,
  address         text,
  lat             double precision,          -- filled automatically from address if null
  lng             double precision,
  ats_provider    text not null default 'manual',
  ats_slug        text,
  location_filter text,                      -- e.g. 'Akron': only keep roles in that location
  created_at      timestamptz not null default now()
);

-- Upgrades for databases created from the first version of this file.
alter table public.companies add column if not exists location_filter text;
alter table public.companies add column if not exists source text not null default 'seed';
alter table public.companies add column if not exists discovery_status text;
alter table public.companies add column if not exists discovery_note text;
alter table public.companies add column if not exists google_place_id text;
alter table public.companies add column if not exists coords_source text;
alter table public.companies add column if not exists coords_updated_at timestamptz;
create unique index if not exists companies_google_place_idx on public.companies (google_place_id) where google_place_id is not null;
alter table public.companies alter column lat drop not null;
alter table public.companies alter column lng drop not null;
-- ats_provider is 'manual' or any connector id in lib/ats/providers.ts (validated in code).
alter table public.companies drop constraint if exists companies_ats_provider_check;

create table if not exists public.jobs (
  id            uuid primary key default gen_random_uuid(),
  company_id    text not null references public.companies(id) on delete cascade,
  external_id   text not null,
  title         text not null,
  department    text,
  location      text,
  remote        boolean not null default false,
  url           text not null,
  posted_at     timestamptz,
  synced_at     timestamptz not null default now(),
  unique (company_id, external_id)
);

create index if not exists jobs_company_idx on public.jobs (company_id);

drop view if exists public.companies_with_job_counts;
create view public.companies_with_job_counts
with (security_invoker = true) as
select c.*, coalesce(j.n, 0)::int as job_count
from public.companies c
left join (select company_id, count(*) as n from public.jobs group by company_id) j
  on j.company_id = c.id;

-- Public can read; only the service role (used by /api/sync) can write.
alter table public.companies enable row level security;
alter table public.jobs enable row level security;

drop policy if exists "public read companies" on public.companies;
create policy "public read companies" on public.companies for select using (true);

drop policy if exists "public read jobs" on public.jobs;
create policy "public read jobs" on public.jobs for select using (true);
