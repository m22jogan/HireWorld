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

-- ---------------------------------------------------------------------------
-- Accounts (Supabase Auth with Google). Every row belongs to one user and is
-- readable/writable only by that user (Row Level Security).
-- ---------------------------------------------------------------------------

create table if not exists public.saved_jobs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  company_id    text references public.companies(id) on delete set null,
  external_id   text not null,
  company_name  text not null,
  title         text not null,
  location      text,
  url           text not null,
  created_at    timestamptz not null default now(),
  unique (user_id, company_id, external_id)
);

create table if not exists public.saved_searches (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name          text not null,
  query         text not null default '',
  remote_only   boolean not null default false,
  created_at    timestamptz not null default now()
);

create table if not exists public.resumes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users(id) on delete cascade,
  file_name     text not null,
  storage_path  text not null unique,
  size_bytes    integer not null,
  content_type  text,
  created_at    timestamptz not null default now()
);

alter table public.saved_jobs enable row level security;
alter table public.saved_searches enable row level security;
alter table public.resumes enable row level security;

drop policy if exists "own saved jobs" on public.saved_jobs;
create policy "own saved jobs" on public.saved_jobs for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own saved searches" on public.saved_searches;
create policy "own saved searches" on public.saved_searches for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "own resumes" on public.resumes;
create policy "own resumes" on public.resumes for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id and storage_path like auth.uid()::text || '/%');

-- Private bucket for resume files: PDF/Word, max 5 MB, one folder per user.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resumes', 'resumes', false, 5242880, array[
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "resumes: read own" on storage.objects;
create policy "resumes: read own" on storage.objects for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes: upload own" on storage.objects;
create policy "resumes: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "resumes: delete own" on storage.objects;
create policy "resumes: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = auth.uid()::text);
