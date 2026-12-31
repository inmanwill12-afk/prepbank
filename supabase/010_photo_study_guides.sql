-- PrepBank upgrade 10: study guides made from photos. Each guide is private to its owner.
-- Only adds new things. Safe to re-run.

create table if not exists public.guides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  page_count int not null default 0,
  pages jsonb not null default '[]'::jsonb, -- [{photo, blocks: [{type, text, marker, level, rows, path}]}]
  created_at timestamptz not null default now()
);
-- Study pack: {units: [{name, ideas, formulas}], missing, parts: [[question]]}
alter table public.guides add column if not exists pack jsonb;
create index if not exists guides_owner on public.guides (user_id, created_at desc);
alter table public.guides enable row level security;
revoke all on public.guides from anon;
grant select, insert, update, delete on public.guides to authenticated;
drop policy if exists "own guides" on public.guides;
create policy "own guides" on public.guides for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Private bucket: page photos and cut-out pictures, in a folder named after the student's id
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guides', 'guides', false, 5242880, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg'];
drop policy if exists "own guide files" on storage.objects;
create policy "own guide files" on storage.objects for all to authenticated
  using (bucket_id = 'guides' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'guides' and (storage.foldername(name))[1] = auth.uid()::text);

select 'ok' as status;
