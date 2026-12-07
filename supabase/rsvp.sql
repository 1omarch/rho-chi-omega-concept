-- Phase 13: Free RSVP with a headcount, right on the Events page.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
--
-- HOW IT WORKS
--   * When an officer adds an event they can tick "Collect RSVPs on this site". They may also set a space limit
--     and how many extra guests each soror may add (extra tickets are bought through the soror, so no outsiders sign in).
--   * A soror taps RSVP on the Events page, picks how many guests she is bringing, and she is counted.
--   * Everyone signed in sees only the totals ("18 going"). Only officers with the Events tool see the names.
--   * RSVPs are removed together with the event (7 days after it, see supabase/events.sql).
-- Run this AFTER events.sql and access.sql.

-- 1. Three new settings on each event ------------------------------------------------------------
alter table public.chapter_events add column if not exists rsvp_on         boolean not null default false;
alter table public.chapter_events add column if not exists rsvp_capacity   integer check (rsvp_capacity is null or rsvp_capacity between 1 and 2000);
alter table public.chapter_events add column if not exists rsvp_max_guests integer not null default 0 check (rsvp_max_guests between 0 and 5);

-- 2. The RSVPs: one row per soror per event ------------------------------------------------------
create table if not exists public.event_rsvps (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid not null references public.chapter_events(id) on delete cascade,
  member_id   uuid not null references public.members(id) on delete cascade,
  guests      integer not null default 0 check (guests between 0 and 5),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (event_id, member_id)
);
create index if not exists event_rsvps_event_idx on public.event_rsvps (event_id);
alter table public.event_rsvps enable row level security;
revoke all on public.event_rsvps from anon, authenticated;
grant select on public.event_rsvps to authenticated;       -- changes go through the functions below only

drop policy if exists "rsvps: own read"      on public.event_rsvps;
drop policy if exists "rsvps: officers read" on public.event_rsvps;
create policy "rsvps: own read"      on public.event_rsvps for select to authenticated using (member_id = public.my_member_id());
create policy "rsvps: officers read" on public.event_rsvps for select to authenticated using (public.has_access('events'));

-- 3. RSVP (or change my guests) ------------------------------------------------------------------
create or replace function public.event_rsvp_set(p_event uuid, p_guests integer)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  me uuid := public.my_member_id();
  ev public.chapter_events%rowtype;
  others integer;
  g integer := greatest(coalesce(p_guests, 0), 0);
begin
  if me is null or not public.is_member() then return jsonb_build_object('status', 'denied'); end if;
  select * into ev from public.chapter_events where id = p_event for update;      -- the lock keeps two sorors from taking the last spot together
  if not found or not ev.rsvp_on then return jsonb_build_object('status', 'closed'); end if;
  if ev.event_date < current_date - 1 then return jsonb_build_object('status', 'closed'); end if;
  if g > ev.rsvp_max_guests then return jsonb_build_object('status', 'too_many_guests', 'max', ev.rsvp_max_guests); end if;
  if ev.rsvp_capacity is not null then
    select coalesce(sum(1 + guests), 0) into others from public.event_rsvps where event_id = p_event and member_id <> me;
    if others + 1 + g > ev.rsvp_capacity then
      return jsonb_build_object('status', 'full', 'left', greatest(ev.rsvp_capacity - others, 0));
    end if;
  end if;
  insert into public.event_rsvps (event_id, member_id, guests) values (p_event, me, g)
    on conflict (event_id, member_id) do update set guests = excluded.guests, updated_at = now();
  return jsonb_build_object('status', 'ok', 'guests', g);
end $$;

-- 4. Cancel my RSVP -------------------------------------------------------------------------------
create or replace function public.event_rsvp_cancel(p_event uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public.my_member_id();
begin
  if me is null or not public.is_member() then return jsonb_build_object('status', 'denied'); end if;
  delete from public.event_rsvps where event_id = p_event and member_id = me;
  return jsonb_build_object('status', 'ok');
end $$;

-- 5. Totals for every event (any signed-in soror; no names) -------------------------------------
create or replace function public.event_headcounts()
returns table (event_id uuid, sorors integer, guests integer, total integer)
language sql stable security definer set search_path = public as $$
  select r.event_id, count(*)::int, coalesce(sum(r.guests), 0)::int, (count(*) + coalesce(sum(r.guests), 0))::int
    from public.event_rsvps r
   where public.is_member()
   group by r.event_id;
$$;

-- 6. Who is coming (officers with the Events tool only) -------------------------------------------
create or replace function public.event_rsvp_list(p_event uuid)
returns table (full_name text, email text, guests integer, rsvp_at timestamptz)
language sql stable security definer set search_path = public as $$
  select m.full_name, m.email, r.guests, r.created_at
    from public.event_rsvps r join public.members m on m.id = r.member_id
   where r.event_id = p_event and public.has_access('events')
   order by m.full_name nulls last, m.email;
$$;

revoke all on function public.event_rsvp_set(uuid, integer), public.event_rsvp_cancel(uuid), public.event_headcounts(), public.event_rsvp_list(uuid) from public, anon;
grant execute on function public.event_rsvp_set(uuid, integer), public.event_rsvp_cancel(uuid), public.event_headcounts(), public.event_rsvp_list(uuid) to authenticated;

-- 7. Check (optional): all three should say true
select (select count(*) from information_schema.columns where table_name = 'chapter_events' and column_name in ('rsvp_on', 'rsvp_capacity', 'rsvp_max_guests')) = 3 as event_settings_ready,
       (select count(*) from information_schema.tables where table_name = 'event_rsvps') = 1 as rsvp_table_ready,
       (select count(*) from pg_proc where proname in ('event_rsvp_set', 'event_rsvp_cancel', 'event_headcounts', 'event_rsvp_list')) = 4 as rsvp_functions_ready;
