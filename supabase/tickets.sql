-- Phase 17: Tickets with a QR code, scanning at the door, and "please register" reminders.
-- Run AFTER rsvp.sql, push.sql, checkin.sql, access.sql and attendance.sql.
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
--
--   * Each registration gets a private random code. The QR picture is drawn on screen from it; no picture is stored.
--   * The front desk scans it with a phone camera. For a chapter meeting, she is also counted in attendance.
--   * Tickets disappear the day after the event; registrations are deleted with the event 7 days later.
--   * Sorors who have not registered get a phone reminder 7 days and 2 days before.
--   * Attendance records are kept for 1 year.

alter table public.chapter_events add column if not exists is_meeting boolean not null default false;
alter table public.event_rsvps    add column if not exists code uuid not null default gen_random_uuid();
alter table public.event_rsvps    add column if not exists checked_in_at timestamptz;
create unique index if not exists event_rsvps_code_idx on public.event_rsvps (code);

update public.retention_rules set keep_days = 365 where key = 'attendance';

-- the front desk scans a ticket
create or replace function public.ticket_scan(p_code uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.event_rsvps%rowtype;
  e public.chapter_events%rowtype;
  today date := (now() at time zone 'America/Chicago')::date;
  who text; sid uuid; present int; again boolean;
begin
  if not (public.has_access('meeting') or public.has_access('events')) then return jsonb_build_object('status', 'not_staff'); end if;
  select * into r from public.event_rsvps where code = p_code;
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  select * into e from public.chapter_events where id = r.event_id;
  if e.event_date <> today then return jsonb_build_object('status', 'wrong_day', 'title', e.title, 'date', e.event_date); end if;
  select coalesce(full_name, email) into who from public.members where id = r.member_id;
  again := r.checked_in_at is not null;
  update public.event_rsvps set checked_in_at = coalesce(checked_in_at, now()) where id = r.id;

  if e.is_meeting then
    perform pg_advisory_xact_lock(hashtext(e.id::text));            -- two desks scanning at once make one record, not two
    -- today's record for this meeting, else the check-in that is open now, else start one
    select s.id into sid from public.checkin_sessions s
     where s.title = left(e.title, 80) and (s.opened_at at time zone 'America/Chicago')::date = today
     order by s.opened_at desc limit 1;
    if sid is null then
      select s.id into sid from public.checkin_sessions s
       where s.closed_at is null and s.opened_at > now() - interval '6 hours' order by s.opened_at desc limit 1;
    end if;
    if sid is null then
      insert into public.checkin_sessions (title, opened_by) values (left(e.title, 80), public.my_member_id()) returning id into sid;
    end if;
    insert into public.checkins (session_id, member_id) values (sid, r.member_id) on conflict do nothing;
    select count(*)::int into present from public.checkins where session_id = sid;
  end if;

  return jsonb_build_object('status', 'ok', 'name', who, 'guests', r.guests, 'title', e.title, 'again', again,
                            'present', present, 'cost', e.price_text);
end $$;
revoke all on function public.ticket_scan(uuid) from public, anon;
grant execute on function public.ticket_scan(uuid) to authenticated;

-- "please register" for sorors who have not, 7 days and 2 days before (sent by the existing reminder sender)
create or replace function public.nudge_unregistered()
returns int language plpgsql security definer set search_path = public as $$
declare
  e record; today date := (now() at time zone 'America/Chicago')::date; n int; total int := 0;
begin
  for e in select * from public.chapter_events where rsvp_on and (event_date - today) in (7, 2) loop
    insert into public.reminder_log (key) values ('nudge:' || e.id || ':' || (e.event_date - today)) on conflict do nothing;
    if not found then continue; end if;                              -- already sent
    if e.rsvp_capacity is not null and
       (select coalesce(sum(1 + guests), 0) from public.event_rsvps where event_id = e.id) >= e.rsvp_capacity then continue; end if;
    insert into public.notifications (title, body, url, audience)
    select 'Please register', left(left(e.title, 150) || ' is ' || to_char(e.event_date, 'Dy, Mon FMDD') || '. Tap to register.', 240),
           'portal-events.html', 'member:' || m.id
      from public.members m
     where m.active
       and exists (select 1 from public.push_subscriptions p where p.member_id = m.id)
       and not exists (select 1 from public.event_rsvps r where r.event_id = e.id and r.member_id = m.id);
    get diagnostics n = row_count;
    total := total + n;
  end loop;
  return total;
end $$;
revoke all on function public.nudge_unregistered() from public, anon, authenticated;
select cron.schedule('rco-nudge', '0 15 * * *', 'select public.nudge_unregistered()');      -- about 9 AM Central

-- Check: all three should say true
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'event_rsvps' and column_name in ('code', 'checked_in_at')) = 2 as tickets_ready,
       (select count(*) from cron.job where jobname = 'rco-nudge') = 1 as reminders_ready,
       (select keep_days from public.retention_rules where key = 'attendance') = 365 as attendance_kept_one_year;
