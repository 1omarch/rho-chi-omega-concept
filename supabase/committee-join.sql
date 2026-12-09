-- Committee sign-ups: lets a committee chair (and roster officers) see who has joined a committee.
-- Sorors join and leave from the Committees page; the rule that lets each soror add or remove her own row already exists.
-- Only names and roles are returned. Never emails, phones or anything else.
create or replace function public.committee_roster(c text)
returns table (full_name text, role text)
language sql stable security definer set search_path = public as $$
  select m.full_name, mc.role
  from public.member_committees mc
  join public.members m on m.id = mc.member_id
  where mc.committee = c
    and m.active
    and (public.is_chair_of(c) or public.has_access('roster'))
  order by (mc.role = 'Member'), m.full_name;
$$;
revoke all on function public.committee_roster(text) from public, anon;
grant execute on function public.committee_roster(text) to authenticated;

-- check: should say true
select exists (select 1 from pg_proc where proname = 'committee_roster') as ready;
