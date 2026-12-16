-- Each soror's time zone, so reminders arrive in her own time. The website saves it by itself, from her phone or computer.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- Run this BEFORE updating the send-reminders function. Until a soror's zone is saved, she keeps getting Central Time.

alter table public.members add column if not exists timezone text;

-- a soror can only ever set her own zone, and only to a real one (for example America/New_York)
create or replace function public.set_my_timezone(tz text) returns text
language plpgsql security definer set search_path = public as $f$
begin
  if not public.is_member() then raise exception 'Please sign in.'; end if;
  if tz is null or not exists (select 1 from pg_timezone_names where name = tz) then raise exception 'Unknown time zone.'; end if;
  update public.members set timezone = tz where id = public.my_member_id();
  return tz;
end $f$;
revoke all on function public.set_my_timezone(text) from public, anon;
grant execute on function public.set_my_timezone(text) to authenticated;

-- check: both should say true
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'timezone') as column_ready,
       exists (select 1 from pg_proc where proname = 'set_my_timezone') as function_ready;
