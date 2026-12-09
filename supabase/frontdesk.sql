-- Phase 18: Front desk access for the Philacter, without making her an officer.
-- Run AFTER access.sql, attendance.sql and tickets.sql.
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- If access.sql, checkin.sql or tickets.sql is ever run again, run this file again after it.
--
--   * "Front desk" is its own switch on a soror. She stays an ordinary soror and sees no officer tools.
--   * She can scan tickets and check sorors in by name on the day. She cannot see records, emails or the roster.
--   * Only admins can give or remove it.
--   * A check-in that was started by door scans does not ask sorors at home to tap "I'm here".

alter table public.members          add column if not exists front_desk   boolean not null default false;
alter table public.checkin_sessions add column if not exists self_checkin boolean not null default true;

create or replace function public.my_front_desk()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select m.front_desk from public.members m
                    where m.active and m.email = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1), false);
$$;
create or replace function public.can_door()
returns boolean language sql stable security definer set search_path = public as $$
  select public.my_front_desk() or public.has_access('meeting') or public.has_access('events');
$$;

create or replace function public.front_desk_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if tg_op = 'INSERT' then new.front_desk := false;
    elsif new.front_desk is distinct from old.front_desk then raise exception 'Only admins can change officer access.';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    if new.front_desk is distinct from old.front_desk then new.access_updated_at := now(); end if;
  end if;
  return new;
end $$;
drop trigger if exists members_front_desk_trg on public.members;
create trigger members_front_desk_trg before insert or update on public.members
  for each row execute function public.front_desk_guard();

-- the attendance record for a meeting event today (internal)
create or replace function public.door_session(p_event uuid, p_create boolean)
returns uuid language plpgsql security definer set search_path = public as $$
declare e public.chapter_events%rowtype; sid uuid; today date := (now() at time zone 'America/Chicago')::date;
begin
  select * into e from public.chapter_events where id = p_event;
  if not found then return null; end if;
  if p_create then perform pg_advisory_xact_lock(hashtext(p_event::text)); end if;   -- two desks make one record, not two
  select s.id into sid from public.checkin_sessions s
   where s.title = left(e.title, 80) and (s.opened_at at time zone 'America/Chicago')::date = today
   order by s.opened_at desc limit 1;
  if sid is null then
    select s.id into sid from public.checkin_sessions s
     where s.closed_at is null and s.opened_at > now() - interval '6 hours' order by s.opened_at desc limit 1;
  end if;
  if sid is null and p_create then
    insert into public.checkin_sessions (title, opened_by, self_checkin)
    values (left(e.title, 80), public.my_member_id(), false) returning id into sid;
  end if;
  return sid;
end $$;

-- scanning a ticket (replaces the version in tickets.sql)
create or replace function public.ticket_scan(p_code uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  r public.event_rsvps%rowtype;
  e public.chapter_events%rowtype;
  today date := (now() at time zone 'America/Chicago')::date;
  who text; sid uuid; present int; again boolean;
begin
  if not public.can_door() then return jsonb_build_object('status', 'not_staff'); end if;
  select * into r from public.event_rsvps where code = p_code;
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  select * into e from public.chapter_events where id = r.event_id;
  if e.event_date <> today then return jsonb_build_object('status', 'wrong_day', 'title', e.title, 'date', e.event_date); end if;
  select coalesce(full_name, email) into who from public.members where id = r.member_id;
  again := r.checked_in_at is not null;
  update public.event_rsvps set checked_in_at = coalesce(checked_in_at, now()) where id = r.id;
  if e.is_meeting then
    sid := public.door_session(e.id, true);
    insert into public.checkins (session_id, member_id) values (sid, r.member_id) on conflict do nothing;
    select count(*)::int into present from public.checkins where session_id = sid;
  end if;
  return jsonb_build_object('status', 'ok', 'name', who, 'guests', r.guests, 'title', e.title, 'again', again,
                            'present', present, 'cost', e.price_text);
end $$;

-- what the front desk page shows today
create or replace function public.door_today()
returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'America/Chicago')::date; items jsonb;
begin
  if not public.can_door() then return jsonb_build_object('allowed', false); end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'event', 'id', e.id, 'title', e.title, 'is_meeting', e.is_meeting,
           'present', case when e.is_meeting
                        then (select count(*) from public.checkins c where c.session_id = public.door_session(e.id, false))
                        else (select count(*) from public.event_rsvps r where r.event_id = e.id and r.checked_in_at is not null) end)
         order by e.start_time nulls last), '[]'::jsonb)
    into items from public.chapter_events e where e.event_date = today and e.rsvp_on;
  -- a check-in an officer opened by hand, when there is no meeting event today
  if not exists (select 1 from public.chapter_events where event_date = today and rsvp_on and is_meeting) then
    items := items || coalesce((select jsonb_agg(jsonb_build_object('kind', 'session', 'id', s.id, 'title', s.title, 'is_meeting', true,
                'present', (select count(*) from public.checkins c where c.session_id = s.id)))
              from (select * from public.checkin_sessions where closed_at is null and opened_at > now() - interval '6 hours'
                     order by opened_at desc limit 1) s), '[]'::jsonb);
  end if;
  return jsonb_build_object('allowed', true, 'items', items);
end $$;

-- names for check-in by name: names only
create or replace function public.door_people(p_kind text, p_id uuid)
returns table (member_id uuid, full_name text, present boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare e public.chapter_events%rowtype; sid uuid;
begin
  if not public.can_door() then return; end if;
  if p_kind = 'event' then
    select * into e from public.chapter_events where id = p_id;
    if not found then return; end if;
    if not e.is_meeting then                       -- an event: only the sorors who registered
      return query select m.id, coalesce(m.full_name, split_part(m.email, '@', 1)), r.checked_in_at is not null
                     from public.event_rsvps r join public.members m on m.id = r.member_id
                    where r.event_id = p_id order by 2;
      return;
    end if;
    sid := public.door_session(p_id, false);
  else
    sid := p_id;
  end if;
  return query select m.id, coalesce(m.full_name, split_part(m.email, '@', 1)),
                      exists (select 1 from public.checkins c where c.session_id = sid and c.member_id = m.id)
                 from public.members m where m.active order by 2;
end $$;

create or replace function public.door_mark(p_kind text, p_id uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
declare e public.chapter_events%rowtype; sid uuid; today date := (now() at time zone 'America/Chicago')::date;
begin
  if not public.can_door() then raise exception 'You do not have front desk access.'; end if;
  if p_kind = 'event' then
    select * into e from public.chapter_events where id = p_id and event_date = today;
    if not found then raise exception 'That event is not today.'; end if;
    update public.event_rsvps set checked_in_at = coalesce(checked_in_at, now()) where event_id = p_id and member_id = p_member;
    if not e.is_meeting then
      if not found then raise exception 'She has not registered for this event.'; end if;
      return;
    end if;
    sid := public.door_session(p_id, true);
  else
    select s.id into sid from public.checkin_sessions s
     where s.id = p_id and s.closed_at is null and s.opened_at > now() - interval '6 hours';
    if sid is null then raise exception 'That check-in is closed.'; end if;
  end if;
  insert into public.checkins (session_id, member_id) values (sid, p_member) on conflict do nothing;
end $$;

-- opening check-in after door scans have started keeps ONE record
create or replace function public.open_checkin(p_title text default 'Chapter meeting')
returns uuid language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.has_access('meeting') then raise exception 'You do not have access to meeting tools.'; end if;
  select s.id into sid from public.checkin_sessions s
   where not s.self_checkin and s.opened_at > now() - interval '6 hours' order by s.opened_at desc limit 1;
  update public.checkin_sessions set closed_at = now() where closed_at is null and id is distinct from sid;
  if sid is not null then
    update public.checkin_sessions set self_checkin = true, closed_at = null where id = sid;
    return sid;
  end if;
  insert into public.checkin_sessions (title, opened_by)
    values (coalesce(nullif(btrim(p_title), ''), 'Chapter meeting'), public.my_member_id()) returning id into sid;
  return sid;
end $$;

create or replace function public.check_in(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_member_id();
begin
  if me is null then raise exception 'You need to be signed in.'; end if;
  if not exists (select 1 from public.checkin_sessions s
                  where s.id = p_session and s.closed_at is null and s.opened_at > now() - interval '6 hours'
                    and (s.self_checkin or public.has_access('meeting'))) then
    raise exception 'This meeting check-in is closed.';
  end if;
  insert into public.checkins (session_id, member_id) values (p_session, me) on conflict do nothing;
end $$;

create or replace function public.my_checkin()
returns table (session_id uuid, title text, opened_at timestamptz, i_checked_in boolean, present_count int)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.opened_at,
         exists (select 1 from public.checkins c where c.session_id = s.id and c.member_id = public.my_member_id()),
         case when public.has_access('meeting') then (select count(*)::int from public.checkins c where c.session_id = s.id) end
    from public.checkin_sessions s
   where public.is_member() and s.closed_at is null and s.opened_at > now() - interval '6 hours'
     and (s.self_checkin or public.has_access('meeting')
          or exists (select 1 from public.checkins c where c.session_id = s.id and c.member_id = public.my_member_id()))
   order by s.opened_at desc
   limit 1;
$$;

revoke all on function public.door_session(uuid, boolean), public.front_desk_guard() from public, anon, authenticated;
revoke all on function public.my_front_desk(), public.can_door(), public.ticket_scan(uuid), public.door_today(),
  public.door_people(text, uuid), public.door_mark(text, uuid, uuid), public.open_checkin(text), public.check_in(uuid), public.my_checkin() from public, anon;
grant execute on function public.my_front_desk(), public.can_door(), public.ticket_scan(uuid), public.door_today(),
  public.door_people(text, uuid), public.door_mark(text, uuid, uuid), public.open_checkin(text), public.check_in(uuid), public.my_checkin() to authenticated;

-- Check: both should say true
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'front_desk') = 1 as front_desk_switch_ready,
       (select count(*) from pg_proc where proname in ('my_front_desk', 'can_door', 'door_today', 'door_people', 'door_mark')) = 5 as front_desk_page_ready;
