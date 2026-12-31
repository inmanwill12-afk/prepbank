-- Run after schema.sql: first-version columns, functions and rules that are on the live database
alter table public.profiles add column is_premium boolean not null default false;
alter table public.tests add column description text, add column is_premium boolean default false, add column is_published boolean default true;
create function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$ select coalesce((select is_admin from public.profiles where id = auth.uid()), false) $$;
create function public.is_premium() returns boolean language sql stable security definer set search_path = public as $$ select false $$;
create function public.demo_unlock() returns void language sql as $$ select $$;
create function public.set_display_name(new_name text) returns void language sql security definer set search_path = public as $$ update public.profiles set display_name = left(trim(new_name), 40) where id = auth.uid() $$;
create function public.tests_sync() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger tests_sync_trg before insert or update on public.tests for each row execute function public.tests_sync();
create view public.test_list with (security_invoker = true) as select id from public.tests;
create policy "tests insert" on public.tests for insert with check (auth.uid() is not null);
create policy "tests modify" on public.tests for update using (created_by = auth.uid() or public.is_admin());
create policy "tests delete" on public.tests for delete using (created_by = auth.uid() or public.is_admin());
create policy "tests read" on public.tests for select using (is_published or created_by = auth.uid());
create policy "classes insert" on public.classes for insert with check (auth.uid() is not null);
create policy "classes modify" on public.classes for update using (created_by = auth.uid() or public.is_admin());
create policy "classes delete" on public.classes for delete using (created_by = auth.uid() or public.is_admin());
create policy "classes read" on public.classes for select using (true);
create policy "attempts own" on public.attempts for all using (user_id = auth.uid() or public.is_admin()) with check (user_id = auth.uid());
