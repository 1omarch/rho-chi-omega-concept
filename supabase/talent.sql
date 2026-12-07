-- Phase 15: Talent & Expertise Inventory ("Share your talents" chat + officer Talent finder).
-- Run AFTER access.sql. Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
--
-- WHO CAN SEE WHAT
--   * Every signed-in soror can fill in, read and update HER OWN talent profile (one per soror).
--   * Officers with the "Talent finder" tool (area 'talent'), and admins, can read everyone's answers and remove one.
--   * Nobody else can see the answers. Nothing here is public.
--   * Answers stay until the soror is removed from the roster (then they are deleted with her), or an officer removes them.

-- 1. The answers ------------------------------------------------------------------------------------
create table if not exists public.talent_profiles (
  member_id   uuid primary key references public.members(id) on delete cascade,
  full_name   text not null check (char_length(full_name) between 1 and 120),
  email       text not null check (char_length(email) <= 200),
  phone       text check (phone is null or char_length(phone) <= 40),
  employment  text check (employment is null or char_length(employment) <= 80),
  answers     jsonb not null default '{}'::jsonb,           -- everything she picked, grouped (see js/talent.js)
  tags        text[] not null default '{}',                 -- the same picks flattened, for searching
  share_ways  text[] not null default '{}',                 -- how she is willing to help
  opportunities text check (opportunities is null or char_length(opportunities) <= 2000),
  anything_else text check (anything_else is null or char_length(anything_else) <= 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint talent_answers_size check (pg_column_size(answers) < 60000)
);
create index if not exists talent_tags_idx on public.talent_profiles using gin (tags);
alter table public.talent_profiles enable row level security;

revoke all on public.talent_profiles from anon, authenticated;
grant select, insert, delete on public.talent_profiles to authenticated;
grant update (full_name, email, phone, employment, answers, tags, share_ways, opportunities, anything_else, updated_at)
  on public.talent_profiles to authenticated;

drop policy if exists "talent: own read"      on public.talent_profiles;
drop policy if exists "talent: own add"       on public.talent_profiles;
drop policy if exists "talent: own update"    on public.talent_profiles;
drop policy if exists "talent: finder read"   on public.talent_profiles;
drop policy if exists "talent: finder delete" on public.talent_profiles;

create policy "talent: own read"   on public.talent_profiles for select to authenticated using (member_id = public.my_member_id());
create policy "talent: own add"    on public.talent_profiles for insert to authenticated with check (member_id = public.my_member_id());
create policy "talent: own update" on public.talent_profiles for update to authenticated
  using (member_id = public.my_member_id()) with check (member_id = public.my_member_id());
create policy "talent: finder read"   on public.talent_profiles for select to authenticated using (public.has_access('talent'));
create policy "talent: finder delete" on public.talent_profiles for delete to authenticated using (public.has_access('talent'));

-- keep "last updated" honest
create or replace function public.talent_touch()
returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists talent_touch_trg on public.talent_profiles;
create trigger talent_touch_trg before update on public.talent_profiles
  for each row execute function public.talent_touch();

-- 2. New officer tool: "Talent finder" (area 'talent') ---------------------------------------------------
alter table public.members drop constraint if exists members_access_areas_ok;
alter table public.members add constraint members_access_areas_ok
  check (access_areas <@ array['roster', 'events', 'gallery', 'suggestions', 'meeting', 'finance', 'talent']::text[]);

create or replace function public.my_access()
returns table (access_title text, access_areas text[])
language sql stable security definer set search_path = public as $$
  select m.access_title,
         case when m.role = 'admin'   then array['roster', 'events', 'gallery', 'suggestions', 'meeting', 'finance', 'talent']::text[]
              when m.role = 'officer' then m.access_areas
              else '{}'::text[] end
    from public.members m
   where m.active and m.email = lower(coalesce(auth.jwt() ->> 'email', ''))
   limit 1;
$$;
revoke all on function public.my_access() from public, anon;
grant execute on function public.my_access() to authenticated;

-- 3. Check it worked: should return  talent_ready = true
select to_regclass('public.talent_profiles') is not null as talent_ready;
