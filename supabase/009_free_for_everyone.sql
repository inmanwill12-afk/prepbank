-- PrepBank upgrade 9: PrepBank is free for everyone.
--   1) every signed-in student can open every test
--   2) students can no longer look up each other's email addresses
--   3) a daily limit on AI requests per student
-- Safe to re-run. Works with both the old and new versions of the site, so run it
-- before or after the new code goes live.

-- 1) Every test is free ------------------------------------------------
drop policy if exists "free or unlocked tests are readable" on public.tests;
drop policy if exists "signed-in users read tests" on public.tests;
create policy "signed-in users read tests" on public.tests
  for select using (auth.uid() is not null);
alter table public.tests alter column is_free set default true;
update public.tests set is_free = true where is_free is distinct from true;

-- 2) Emails stay private ------------------------------------------------
-- Profiles are readable by all signed-in students (names on tests, leaderboard), so
-- they must not hold emails. Supabase keeps the real one in auth.users, which only
-- the project owner can see.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, is_admin)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    lower(new.email) = 'inmanwill12@gmail.com'
  ) on conflict (id) do nothing;
  insert into public.subscriptions (user_id, status) values (new.id, 'free')
  on conflict (user_id) do nothing;
  return new;
end $$;
alter table public.profiles alter column email drop not null;
update public.profiles set email = null where email is not null;

-- 3) Daily AI limit -----------------------------------------------------
create table if not exists public.ai_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  action text not null,
  used int not null default 0,
  primary key (user_id, day, action)
);
-- Only the server touches this table (no policies = no access from the browser)
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from public, anon, authenticated;

-- Counts one request; returns false once the student is over today's limit.
-- Admins aren't limited.
create or replace function public.use_ai_quota(p_user uuid, p_action text, p_limit int)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if exists (select 1 from public.profiles where id = p_user and is_admin) then return true; end if;
  insert into public.ai_usage as u (user_id, day, action, used)
  values (p_user, (now() at time zone 'America/Chicago')::date, p_action, 1)
  on conflict (user_id, day, action) do update set used = u.used + 1
  returning used into n;
  return n <= p_limit;
end $$;
revoke execute on function public.use_ai_quota(uuid, text, int) from public, anon, authenticated;
grant execute on function public.use_ai_quota(uuid, text, int) to service_role;

select (select count(*) from public.tests) as tests_now_free,
       (select count(*) from public.profiles where email is not null) as emails_still_visible,
       (select count(*) from public.subscriptions where status = 'active') as active_paid_subscriptions;
