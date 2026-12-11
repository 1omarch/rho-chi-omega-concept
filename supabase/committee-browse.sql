-- Lets every signed-in soror see who is on any committee (the Committees page, "Find a committee").
-- Only names and roles are returned. Never emails, phones or anything else.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
create or replace function public.committee_people(c text)
returns table (full_name text, role text)
language sql stable security definer set search_path = public as $$
  select m.full_name, mc.role
  from public.member_committees mc
  join public.members m on m.id = mc.member_id
  where mc.committee = c
    and m.active
    and public.is_member()
  order by (mc.role = 'Member'), m.full_name;
$$;
revoke all on function public.committee_people(text) from public, anon;
grant execute on function public.committee_people(text) to authenticated;

-- check: should say true
select exists (select 1 from pg_proc where proname = 'committee_people') as ready;
