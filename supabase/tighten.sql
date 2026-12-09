-- Phase 19: the ticks on Officer access now control what an officer can really do.
-- Run AFTER access.sql and frontdesk.sql. Supabase dashboard > SQL Editor > New query > paste all of this > Run.
-- Safe to re-run. Contains no member data. If schema.sql, profiles.sql, activity.sql, push.sql or a phase2 file is
-- ever run again, run this file again after it.
--
--   Before: some things were open to ANY officer, whatever was ticked.
--   After:
--     roster (the list with emails)   Roster, Meeting tools (check-in by name) or Suggestions (who sent it)
--     others' profiles and titles     Roster
--     directory entries               Roster
--     committee lists and chairs      Roster
--     committee meetings              Meeting tools, Events, or that committee's chair
--     notify sorors' phones           Roster, Events or Meeting tools
--     documents and chapter lists     admins only (changing them)
--   Admins can still do everything. Each soror can still manage her own things, as before.

-- the roster
drop policy if exists "roster: officers read all" on public.members;
create policy "roster: officers read all" on public.members for select to authenticated
  using (public.has_access('roster') or public.has_access('meeting') or public.has_access('suggestions'));

-- other sorors' profiles
drop policy if exists "profiles: officers read"  on public.profiles;
drop policy if exists "profiles: officers write" on public.profiles;
create policy "profiles: officers read" on public.profiles for select to authenticated using (public.has_access('roster'));
create policy "profiles: officers write" on public.profiles for all to authenticated
  using (public.has_access('roster')) with check (public.has_access('roster'));

-- titles and honors
create or replace function public.profiles_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if not public.has_access('roster') then
    if tg_op = 'INSERT' then new.title := null; new.honor := null;
    else new.title := old.title; new.honor := old.honor; end if;
  end if;
  return new;
end $$;

-- directory
drop policy if exists "directory: officers write" on public.directory;
create policy "directory: officers write" on public.directory for all to authenticated
  using (public.has_access('roster')) with check (public.has_access('roster'));

-- committee lists and chairs
drop policy if exists "committees: officers all" on public.member_committees;
create policy "committees: officers all" on public.member_committees for all to authenticated
  using (public.has_access('roster')) with check (public.has_access('roster'));

-- committee meetings (same names as push.sql, narrower)
drop policy if exists "meetings: chairs add"    on public.committee_meetings;
drop policy if exists "meetings: chairs edit"   on public.committee_meetings;
drop policy if exists "meetings: chairs remove" on public.committee_meetings;
create policy "meetings: chairs add" on public.committee_meetings for insert to authenticated
  with check (created_by = public.my_member_id()
              and (public.has_access('meeting') or public.has_access('events') or public.is_chair_of(committee)));
create policy "meetings: chairs edit" on public.committee_meetings for update to authenticated
  using      (public.has_access('meeting') or public.has_access('events') or public.is_chair_of(committee))
  with check (public.has_access('meeting') or public.has_access('events') or public.is_chair_of(committee));
create policy "meetings: chairs remove" on public.committee_meetings for delete to authenticated
  using (public.has_access('meeting') or public.has_access('events') or public.is_chair_of(committee));

-- phone notifications
drop policy if exists "notes: officers read" on public.notifications;
drop policy if exists "notes: send"          on public.notifications;
create policy "notes: officers read" on public.notifications for select to authenticated using (public.is_admin());
create policy "notes: send" on public.notifications for insert to authenticated
  with check (created_by = public.my_member_id()
              and (public.has_access('roster') or public.has_access('events') or public.has_access('meeting')
                   or audience = 'member:' || public.my_member_id()::text
                   or (audience like 'committee:%' and public.is_chair_of(substr(audience, 11)))));

-- chapter lists (officers & chairmen, resources) and the private document cabinet
drop policy if exists "content: officers write" on public.portal_content;
create policy "content: officers write" on public.portal_content for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "portal files: officers upload"  on storage.objects;
drop policy if exists "portal files: officers replace" on storage.objects;
drop policy if exists "portal files: officers delete"  on storage.objects;
create policy "portal files: officers upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'portal-files' and public.is_admin());
create policy "portal files: officers replace" on storage.objects for update to authenticated
  using      (bucket_id = 'portal-files' and public.is_admin())
  with check (bucket_id = 'portal-files' and public.is_admin());
create policy "portal files: officers delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portal-files' and public.is_admin());

-- Check: the first two say true. "left_open_to_any_officer" should list only: portal files: members read
-- (that one lets officers open documents filed as "officers only", which is on purpose).
select (select count(*) from pg_policies where tablename in ('committee_meetings', 'notifications')
          and (coalesce(qual, '') ilike '%has_access%' or coalesce(with_check, '') ilike '%has_access%')) = 4 as meeting_and_notify_rules_ready,
       (select prosrc ilike '%has_access%' from pg_proc where proname = 'profiles_guard' limit 1) as title_rule_ready,
       (select string_agg(policyname, ', ' order by policyname) from pg_policies
         where coalesce(qual, '') ilike '%is_officer%' or coalesce(with_check, '') ilike '%is_officer%') as left_open_to_any_officer;
