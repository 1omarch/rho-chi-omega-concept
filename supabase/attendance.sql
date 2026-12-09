-- Phase 16: Meeting attendance records (keep, print, download) and adding a soror by name.
-- Run AFTER checkin.sql and access.sql. Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run.
-- (If checkin.sql or polls.sql is ever run again, run this file again afterwards.)
--
--   * Check-in records are now kept 2 years instead of 30 days (change 730 in Table Editor > retention_rules > attendance).
--   * Quick votes are still deleted after 30 days.
--   * Only people with Meeting tools can see records or add a soror by name. Only admins can delete a record.

insert into public.retention_rules (key, keep_days, note) values
  ('attendance', 730, 'Meeting check-in (attendance) records, counted from the meeting date')
on conflict (key) do nothing;

create or replace function public.purge_polls()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n_closed int; n_gone int; n_sessions int;
begin
  update public.polls set status = 'closed', closed_at = coalesce(closed_at, now())
   where status = 'open' and created_at < now() - interval '1 day';
  get diagnostics n_closed = row_count;
  delete from public.polls where created_at < now() - make_interval(days => public.retention_days('polls', 30));
  get diagnostics n_gone = row_count;
  update public.checkin_sessions set closed_at = coalesce(closed_at, now())
   where closed_at is null and opened_at < now() - interval '6 hours';
  delete from public.checkin_sessions where opened_at < now() - make_interval(days => public.retention_days('attendance', 730));
  get diagnostics n_sessions = row_count;
  return jsonb_build_object('closed', n_closed, 'deleted', n_gone, 'check_ins_deleted', n_sessions);
end $$;
revoke all on function public.purge_polls() from public, anon, authenticated;

-- past and current meetings, newest first
create or replace function public.checkin_history()
returns table (session_id uuid, title text, opened_at timestamptz, closed_at timestamptz, opened_by_name text, present_count int)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.opened_at,
         coalesce(s.closed_at, case when s.opened_at < now() - interval '6 hours' then s.opened_at + interval '6 hours' end),
         m.full_name,
         (select count(*)::int from public.checkins c where c.session_id = s.id)
    from public.checkin_sessions s left join public.members m on m.id = s.opened_by
   where public.has_access('meeting')
   order by s.opened_at desc
   limit 100;
$$;

-- the person at the front desk checks in a soror who has no phone with her
create or replace function public.checkin_add(p_session uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_access('meeting') then raise exception 'You do not have access to meeting tools.'; end if;
  insert into public.checkins (session_id, member_id) values (p_session, p_member) on conflict do nothing;
end $$;

-- take a name off again (a mistake, or someone who tapped from home)
create or replace function public.checkin_remove(p_session uuid, p_member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.has_access('meeting') then raise exception 'You do not have access to meeting tools.'; end if;
  delete from public.checkins where session_id = p_session and member_id = p_member;
end $$;

-- delete a whole record, for example a practice run (admins only)
create or replace function public.checkin_delete(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only admins can delete an attendance record.'; end if;
  update public.polls set status = 'closed', closed_at = coalesce(closed_at, now()), audience = 'everyone', session_id = null
   where session_id = p_session;
  delete from public.checkin_sessions where id = p_session;
end $$;

revoke all on function public.checkin_history(), public.checkin_add(uuid, uuid), public.checkin_remove(uuid, uuid), public.checkin_delete(uuid) from public, anon;
grant execute on function public.checkin_history(), public.checkin_add(uuid, uuid), public.checkin_remove(uuid, uuid), public.checkin_delete(uuid) to authenticated;

-- Check: both should say true
select (select count(*) from pg_proc where proname in ('checkin_history', 'checkin_add', 'checkin_remove', 'checkin_delete')) = 4 as attendance_functions_ready,
       (select keep_days from public.retention_rules where key = 'attendance') >= 365 as records_kept_over_a_year;
