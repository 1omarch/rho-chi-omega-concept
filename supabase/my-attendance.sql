-- Phase 19: My Attendance (proof for sorors who run for office) and "Start meeting check-in" on the Front Desk.
-- Run AFTER attendance.sql, tickets.sql and frontdesk.sql.
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- If attendance.sql, tickets.sql or frontdesk.sql is ever run again, run this file again after it.
--
--   * Every meeting check-in and every event door check-in is added to that soror's own attendance record.
--   * A soror who missed check-in can send a photo as proof. It counts only after an officer with Meeting tools approves it.
--   * Records are kept 3 years (change 1095 in Table Editor > retention_rules > attendance_record).
--   * She sees only her own record. Officers with Meeting tools see everyone's.

create table if not exists public.attendance (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 80),
  event_date  date not null,
  kind        text not null default 'event' check (kind in ('meeting', 'event')),
  source      text not null check (source in ('checkin', 'door', 'photo', 'officer')),
  status      text not null default 'approved' check (status in ('pending', 'approved', 'declined')),
  photo_path  text,
  decided_by  uuid references public.members(id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
-- one line per soror per event per day
create unique index if not exists attendance_once on public.attendance (member_id, event_date, lower(title)) where status <> 'declined';

alter table public.attendance enable row level security;
revoke all on public.attendance from anon, authenticated;
grant select, insert, delete on public.attendance to authenticated;
grant select, delete on public.attendance to service_role;

drop policy if exists "attendance: read own or officers" on public.attendance;
create policy "attendance: read own or officers" on public.attendance for select to authenticated
  using (member_id = public.my_member_id() or public.has_access('meeting'));

drop policy if exists "attendance: send my proof" on public.attendance;
create policy "attendance: send my proof" on public.attendance for insert to authenticated
  with check (member_id = public.my_member_id() and source = 'photo' and status = 'pending' and decided_by is null
              and photo_path like public.my_member_id()::text || '/%'
              and event_date <= (now() at time zone 'America/Chicago')::date);

drop policy if exists "attendance: officers add" on public.attendance;
create policy "attendance: officers add" on public.attendance for insert to authenticated
  with check (public.has_access('meeting') and source = 'officer' and status = 'approved');

drop policy if exists "attendance: remove" on public.attendance;
create policy "attendance: remove" on public.attendance for delete to authenticated
  using (public.has_access('meeting') or (member_id = public.my_member_id() and status <> 'approved'));

-- used by the check-in triggers below
create or replace function public.attendance_add(p_member uuid, p_title text, p_date date, p_kind text, p_source text)
returns void language sql security definer set search_path = public as $$
  insert into public.attendance (member_id, title, event_date, kind, source, status)
  values (p_member, left(coalesce(nullif(btrim(p_title), ''), 'Chapter meeting'), 80), p_date, p_kind, p_source, 'approved')
  on conflict (member_id, event_date, lower(title)) where status <> 'declined'
  do update set status = 'approved', source = excluded.source, kind = excluded.kind;
$$;
revoke all on function public.attendance_add(uuid, text, date, text, text) from public, anon, authenticated;

-- meeting check-in (tapped, scanned, or added by name)
create or replace function public.attendance_from_checkin()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.checkin_sessions%rowtype;
begin
  select * into s from public.checkin_sessions where id = new.session_id;
  if found then
    perform public.attendance_add(new.member_id, s.title, (s.opened_at at time zone 'America/Chicago')::date, 'meeting', 'checkin');
  end if;
  return new;
end $$;
drop trigger if exists attendance_from_checkin on public.checkins;
create trigger attendance_from_checkin after insert on public.checkins
  for each row execute function public.attendance_from_checkin();

-- event door check-in (meetings are already covered by the trigger above)
create or replace function public.attendance_from_door()
returns trigger language plpgsql security definer set search_path = public as $$
declare e public.chapter_events%rowtype;
begin
  if new.checked_in_at is not null and old.checked_in_at is null then
    select * into e from public.chapter_events where id = new.event_id;
    if found and not e.is_meeting then
      perform public.attendance_add(new.member_id, e.title, e.event_date, 'event', 'door');
    end if;
  end if;
  return new;
end $$;
drop trigger if exists attendance_from_door on public.event_rsvps;
create trigger attendance_from_door after update of checked_in_at on public.event_rsvps
  for each row execute function public.attendance_from_door();

-- taking a name off a meeting, or deleting a practice record, also takes it off the soror's record
create or replace function public.checkin_remove(p_session uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_access('meeting') then raise exception 'You do not have access to meeting tools.'; end if;
  delete from public.attendance a using public.checkin_sessions s
   where s.id = p_session and a.member_id = p_member and a.source = 'checkin'
     and a.event_date = (s.opened_at at time zone 'America/Chicago')::date and lower(a.title) = lower(left(btrim(s.title), 80));
  delete from public.checkins where session_id = p_session and member_id = p_member;
end $$;

create or replace function public.checkin_delete(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only admins can delete an attendance record.'; end if;
  delete from public.attendance a using public.checkin_sessions s, public.checkins c
   where s.id = p_session and c.session_id = s.id and a.member_id = c.member_id and a.source = 'checkin'
     and a.event_date = (s.opened_at at time zone 'America/Chicago')::date and lower(a.title) = lower(left(btrim(s.title), 80));
  update public.polls set status = 'closed', closed_at = coalesce(closed_at, now()), audience = 'everyone', session_id = null
   where session_id = p_session;
  delete from public.checkin_sessions where id = p_session;
end $$;

-- officers: photo proof waiting for a decision
create or replace function public.attendance_waiting()
returns table (id uuid, member_id uuid, full_name text, title text, event_date date, kind text, photo_path text)
language sql stable security definer set search_path = public as $$
  select a.id, a.member_id, coalesce(m.full_name, m.email), a.title, a.event_date, a.kind, a.photo_path
    from public.attendance a join public.members m on m.id = a.member_id
   where a.status = 'pending' and public.has_access('meeting')
   order by a.created_at;
$$;

create or replace function public.attendance_decide(p_id uuid, p_ok boolean)
returns void language plpgsql security definer set search_path = public as $$
declare a public.attendance%rowtype;
begin
  if not public.has_access('meeting') then raise exception 'You do not have access to meeting tools.'; end if;
  select * into a from public.attendance where id = p_id and status = 'pending';
  if not found then return; end if;
  if a.member_id = public.my_member_id() and not public.is_admin() then
    raise exception 'Another officer needs to approve your own proof.';
  end if;
  update public.attendance set status = case when p_ok then 'approved' else 'declined' end,
         decided_by = public.my_member_id(), decided_at = now()
   where id = p_id;
end $$;

-- the front desk starts a meeting. Sorors at home are NOT asked to tap "I'm here": they must be checked in at the desk.
create or replace function public.door_start_meeting(p_title text default 'Chapter meeting')
returns uuid language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.can_door() then raise exception 'You do not have front desk access.'; end if;
  perform pg_advisory_xact_lock(hashtext('door_start_meeting'));
  select s.id into sid from public.checkin_sessions s
   where s.closed_at is null and s.opened_at > now() - interval '6 hours' order by s.opened_at desc limit 1;
  if sid is null then
    insert into public.checkin_sessions (title, opened_by, self_checkin)
    values (left(coalesce(nullif(btrim(p_title), ''), 'Chapter meeting'), 80), public.my_member_id(), false)
    returning id into sid;
  end if;
  return sid;
end $$;

revoke all on function public.attendance_waiting(), public.attendance_decide(uuid, boolean), public.door_start_meeting(text) from public, anon;
grant execute on function public.attendance_waiting(), public.attendance_decide(uuid, boolean), public.door_start_meeting(text) to authenticated;

-- private place for proof photos: each soror has her own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attendance-proof', 'attendance-proof', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

drop policy if exists "attendance proof: send" on storage.objects;
create policy "attendance proof: send" on storage.objects for insert to authenticated
  with check (bucket_id = 'attendance-proof' and (storage.foldername(name))[1] = public.my_member_id()::text);
drop policy if exists "attendance proof: read" on storage.objects;
create policy "attendance proof: read" on storage.objects for select to authenticated
  using (bucket_id = 'attendance-proof' and ((storage.foldername(name))[1] = public.my_member_id()::text or public.has_access('meeting')));
drop policy if exists "attendance proof: remove" on storage.objects;
create policy "attendance proof: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'attendance-proof' and ((storage.foldername(name))[1] = public.my_member_id()::text or public.has_access('meeting')));

-- when a record goes, its photo goes too (the reminder sender removes queued files)
create or replace function public.attendance_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.photo_path is not null then
    insert into public.storage_purge_queue (path, bucket) values (old.photo_path, 'attendance-proof') on conflict do nothing;
  end if;
  return old;
end $$;
drop trigger if exists attendance_after_delete on public.attendance;
create trigger attendance_after_delete after delete on public.attendance
  for each row execute function public.attendance_after_delete();

-- keep 3 years (the officers' meeting lists too)
insert into public.retention_rules (key, keep_days, note) values
  ('attendance_record', 1095, 'Each soror''s own attendance record (proof for running for office)')
on conflict (key) do nothing;
update public.retention_rules set keep_days = 1095 where key = 'attendance' and keep_days < 1095;

create or replace function public.purge_attendance()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.attendance
   where event_date < current_date - public.retention_days('attendance_record', 1095)
      or (status = 'declined' and decided_at < now() - interval '30 days');
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_attendance() from public, anon, authenticated;
select cron.schedule('rco-attendance', '17 4 * * *', 'select public.purge_attendance()');

-- Check: all four should say true
select to_regclass('public.attendance') is not null as attendance_records_ready,
       (select count(*) from storage.buckets where id = 'attendance-proof') = 1 as photo_proof_ready,
       (select count(*) from pg_proc where proname = 'door_start_meeting') = 1 as front_desk_start_ready,
       (select keep_days from public.retention_rules where key = 'attendance_record') >= 1095 as kept_three_years;
