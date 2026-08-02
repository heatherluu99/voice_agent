-- Voice Agent: recordings table + storage bucket setup
-- Run in the Supabase SQL editor.

create extension if not exists "pgcrypto";

create table if not exists public.recordings (
  id uuid primary key default gen_random_uuid(),
  storage_path text,
  raw_transcript text,
  processed_text text,
  features jsonb default '{}'::jsonb,
  duration_ms integer,
  status text default 'completed',
  created_at timestamptz default now()
);

create index if not exists recordings_created_at_idx
  on public.recordings (created_at desc);

-- Storage bucket (public read for prototype)
insert into storage.buckets (id, name, public)
values ('recordings', 'recordings', true)
on conflict (id) do update set public = true;

-- Drop old policies if re-running
drop policy if exists "Public read recordings" on storage.objects;
drop policy if exists "Anon upload recordings" on storage.objects;
drop policy if exists "Anon update recordings" on storage.objects;

-- Allow anyone to read files in the recordings bucket
create policy "Public read recordings"
  on storage.objects
  for select
  to public
  using (bucket_id = 'recordings');

-- Allow anon (browser) uploads into the recordings bucket
create policy "Anon upload recordings"
  on storage.objects
  for insert
  to anon, authenticated
  with check (bucket_id = 'recordings');

-- Optional: allow overwrite during development
create policy "Anon update recordings"
  on storage.objects
  for update
  to anon, authenticated
  using (bucket_id = 'recordings')
  with check (bucket_id = 'recordings');
