-- Phase 20: Report Drop Box for the Grammateus.
-- Run AFTER access.sql, talent.sql and feedback.sql.
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- If access.sql or talent.sql is ever run again, run this file again after it.
--
--   * Any soror can send a report file. Her name and the date are added automatically.
--   * Only the sender, officers with the "Report drop box" tool (the Grammateus) and admins can open it.
--   * Reports are kept 2 years (change 730 in Table Editor > retention_rules > reports).

-- 1. New officer tool: "Report drop box" (area 'reports')
alter table public.members drop constraint if exists members_access_areas_ok;
alter table public.members add constraint members_access_areas_ok
  check (access_areas <@ array['roster', 'events', 'gallery', 'suggestions', 'meeting', 'finance', 'talent', 'reports']::text[]);

create or replace function public.my_access()
returns table (access_title text, access_areas text[])
language sql stable security definer set search_path = public as $$
  select m.access_title,
         case when m.role = 'admin'   then array['roster', 'events', 'gallery', 'suggestions', 'meeting', 'finance', 'talent', 'reports']::text[]
              when m.role = 'officer' then m.access_areas
              else '{}'::text[] end
    from public.members m
   where m.active and m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1;
$$;
revoke all on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- 2. The reports
create table if not exists public.reports (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  file_name   text not null check (char_length(file_name) between 1 and 200),
  file_path   text not null,
  status      text not null default 'new' check (status in ('new', 'filed')),
  created_at  timestamptz not null default now()
);

alter table public.reports enable row level security;
revoke all on public.reports from anon, authenticated;
grant select, insert, delete on public.reports to authenticated;
grant update (status) on public.reports to authenticated;
grant select, delete on public.reports to service_role;

drop policy if exists "reports: read own or grammateus" on public.reports;
create policy "reports: read own or grammateus" on public.reports for select to authenticated
  using (member_id = public.my_member_id() or public.has_access('reports'));
drop policy if exists "reports: send" on public.reports;
create policy "reports: send" on public.reports for insert to authenticated
  with check (member_id = public.my_member_id() and status = 'new' and file_path like public.my_member_id()::text || '/%');
drop policy if exists "reports: file" on public.reports;
create policy "reports: file" on public.reports for update to authenticated
  using (public.has_access('reports')) with check (public.has_access('reports'));
drop policy if exists "reports: remove" on public.reports;
create policy "reports: remove" on public.reports for delete to authenticated
  using (public.has_access('reports') or (member_id = public.my_member_id() and status = 'new'));

-- the Grammateus' inbox: who sent it, and any committee that soror chairs
create or replace function public.reports_inbox()
returns table (id uuid, full_name text, chairs text, title text, file_name text, file_path text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, coalesce(m.full_name, m.email),
         (select string_agg(c.committee, ', ' order by c.committee) from public.member_committees c
           where c.member_id = r.member_id and c.role in ('Chair', 'Co-Chair')),
         r.title, r.file_name, r.file_path, r.status, r.created_at
    from public.reports r join public.members m on m.id = r.member_id
   where public.has_access('reports')
   order by r.created_at desc
   limit 300;
$$;
revoke all on function public.reports_inbox() from public, anon;
grant execute on function public.reports_inbox() to authenticated;

-- 3. Private place for the files: each soror has her own folder
insert into storage.buckets (id, name, public, file_size_limit)
values ('reports', 'reports', false, 20971520)
on conflict (id) do nothing;

drop policy if exists "report files: send" on storage.objects;
create policy "report files: send" on storage.objects for insert to authenticated
  with check (bucket_id = 'reports' and (storage.foldername(name))[1] = public.my_member_id()::text);
drop policy if exists "report files: read" on storage.objects;
create policy "report files: read" on storage.objects for select to authenticated
  using (bucket_id = 'reports' and ((storage.foldername(name))[1] = public.my_member_id()::text or public.has_access('reports')));
drop policy if exists "report files: remove" on storage.objects;
create policy "report files: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'reports' and ((storage.foldername(name))[1] = public.my_member_id()::text or public.has_access('reports')));

-- when a report goes, its file goes too (the reminder sender removes queued files)
create or replace function public.reports_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.storage_purge_queue (path, bucket) values (old.file_path, 'reports') on conflict do nothing;
  return old;
end $$;
drop trigger if exists reports_after_delete on public.reports;
create trigger reports_after_delete after delete on public.reports
  for each row execute function public.reports_after_delete();

-- 4. Keep 2 years
insert into public.retention_rules (key, keep_days, note) values
  ('reports', 730, 'Reports sent to the Grammateus')
on conflict (key) do nothing;

create or replace function public.purge_reports()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.reports where created_at < now() - make_interval(days => public.retention_days('reports', 730));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_reports() from public, anon, authenticated;
select cron.schedule('rco-reports', '29 4 * * *', 'select public.purge_reports()');

-- Check: all three should say true
select to_regclass('public.reports') is not null as drop_box_ready,
       (select count(*) from storage.buckets where id = 'reports') = 1 as file_storage_ready,
       (select pg_get_constraintdef(oid) like '%reports%' from pg_constraint where conname = 'members_access_areas_ok') as grammateus_tool_ready;
