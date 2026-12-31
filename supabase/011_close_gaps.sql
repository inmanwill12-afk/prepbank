-- PrepBank upgrade 11: close leftover database access and cap how much one account can store.
-- Run after upgrade 10. Safe to re-run. Nothing students normally do changes.

-- 1) Rules left over from the first version of the site. Postgres allows an action if ANY rule
--    allows it, so these quietly undid the newer, stricter ones. With them a student could post
--    a test under a classmate's name, or rewrite a test after it had been scored.
drop policy if exists "tests insert" on public.tests;
drop policy if exists "tests modify" on public.tests;
drop policy if exists "tests delete" on public.tests;
drop policy if exists "tests read" on public.tests;
drop policy if exists "classes insert" on public.classes;
drop policy if exists "classes modify" on public.classes;
drop policy if exists "classes delete" on public.classes;
drop policy if exists "classes read" on public.classes;
drop policy if exists "signed-in users create classes" on public.classes; -- only admins add classes
drop policy if exists "attempts own" on public.attempts; -- "see" and "record" rules remain

-- 2) People who aren't signed in get no table access at all, even if a rule is wrong one day.
revoke all on all tables in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;

-- 3) Profile pictures must be files uploaded to PrepBank. A link to another site would let its
--    owner log everyone who sees the leaderboard.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_avatar_ours') then
    alter table public.profiles add constraint profiles_avatar_ours check (
      avatar_url is null or avatar_url like 'https://zignzktrjsiklwepuhom.supabase.co/storage/v1/object/public/avatars/%');
  end if;
end $$;

-- 4) Storage caps per student. Admins aren't limited on tests.
create or replace function public.cap_rows()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'authenticated' then return new; end if;
  if tg_table_name = 'tests' then
    if public.is_admin_user() then return new; end if;
    if tg_op = 'INSERT' then new.created_at := now(); end if; -- a made-up date would dodge the daily count
    if length(new.questions::text) + length(new.flashcards::text) > 300000 then raise exception 'This test is too big to save.'; end if;
    if tg_op = 'INSERT' and (select count(*) from public.tests where created_by = auth.uid() and created_at > now() - interval '1 day') >= 20 then
      raise exception 'You can share up to 20 tests a day. Try again tomorrow.';
    end if;
  elsif tg_table_name = 'attempts' then
    new.completed_at := now();
    if length(new.answers::text) > 300000 then raise exception 'These answers are too long to save.'; end if;
    if (select count(*) from public.attempts where user_id = auth.uid() and completed_at > now() - interval '1 day') >= 200 then
      raise exception 'That is a lot of practice for one day. Try again tomorrow.';
    end if;
  elsif tg_table_name = 'guides' then
    if length(new.pages::text) + length(coalesce(new.pack::text, '')) > 3000000 then raise exception 'This guide is too big to save.'; end if;
    if tg_op = 'INSERT' and not exists (select 1 from public.guides where id = new.id)
       and (select count(*) from public.guides where user_id = auth.uid()) >= 100 then
      raise exception 'You can keep up to 100 guides. Delete one you are done with first.';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.cap_rows() from public, anon, authenticated;
drop trigger if exists cap_tests_trg on public.tests;
create trigger cap_tests_trg before insert or update on public.tests for each row execute function public.cap_rows();
drop trigger if exists cap_attempts_trg on public.attempts;
create trigger cap_attempts_trg before insert on public.attempts for each row execute function public.cap_rows();
drop trigger if exists cap_guides_trg on public.guides;
create trigger cap_guides_trg before insert or update on public.guides for each row execute function public.cap_rows();

-- Files: "restrictive" means this must pass as well as the rule that keeps each student in their own folder
create or replace function public.room_for_file(p_bucket text)
returns boolean language sql stable security definer set search_path = public as $$
  select count(*) < case p_bucket when 'avatars' then 10 else 1500 end
  from storage.objects where bucket_id = p_bucket and (storage.foldername(name))[1] = auth.uid()::text;
$$;
revoke execute on function public.room_for_file(text) from public, anon;
grant execute on function public.room_for_file(text) to authenticated;
drop policy if exists "file cap" on storage.objects;
create policy "file cap" on storage.objects as restrictive for insert to authenticated
  with check (public.room_for_file(bucket_id));

-- 5) Indexes for the lookups the site makes most, so pages stay quick as tests and scores add up
create index if not exists attempts_by_user on public.attempts (user_id, completed_at desc);
create index if not exists attempts_by_test on public.attempts (test_id);
create index if not exists tests_by_class on public.tests (class_id);
create index if not exists tests_by_author on public.tests (created_by, created_at desc);

-- Every table should say rls = true
select c.relname as table_name, c.relrowsecurity as rls,
       (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as rules
from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1;
