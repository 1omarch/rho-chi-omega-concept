-- Lets a committee chair or co-chair send a phone notification to her own committee (and only that committee).
-- Officers keep the rights they already have. Re-run this after tighten.sql if you ever re-run that file.
drop policy if exists "notes: send" on public.notifications;
create policy "notes: send" on public.notifications for insert to authenticated
  with check (created_by = public.my_member_id()
              and (public.has_access('roster') or public.has_access('events') or public.has_access('meeting')
                   or audience = 'member:' || public.my_member_id()::text
                   or (audience like 'committee:%' and public.is_chair_of(substr(audience, 11)))));

-- check: should say true
select exists (select 1 from pg_policies where tablename = 'notifications' and policyname = 'notes: send') as ready;
