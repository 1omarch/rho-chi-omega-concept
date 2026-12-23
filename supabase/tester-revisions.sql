-- Tester revisions: retire Pink Impact 2.0 and switch Resources to the December 2026 Committee Chairman Toolkit.
-- Upload the new toolkit FIRST (Storage > portal-files > resources), then run this once in the SQL Editor. Safe to re-run.
-- Contains no member data. Pink Impact sign-ups and meetings are moved to private "removed_" tables, not erased.

create table if not exists public.removed_signups (like public.member_committees including defaults);
create table if not exists public.removed_meetings (like public.committee_meetings including defaults);
alter table public.removed_signups enable row level security;
alter table public.removed_meetings enable row level security;
revoke all on public.removed_signups, public.removed_meetings from anon, authenticated;

begin;
insert into public.removed_signups select * from public.member_committees where committee ilike 'Pink Impact%';
delete from public.member_committees where committee ilike 'Pink Impact%';
insert into public.removed_meetings select * from public.committee_meetings where committee ilike 'Pink Impact%';
delete from public.committee_meetings where committee ilike 'Pink Impact%';

-- take it off the committee lists
update public.portal_content set data = jsonb_set(data, '{groups}', (
    select coalesce(jsonb_agg(jsonb_set(g, '{rows}', (
        select coalesce(jsonb_agg(r order by ro), '[]'::jsonb) from jsonb_array_elements(g->'rows') with ordinality a(r, ro)
         where r->>0 not ilike 'Pink Impact%')) order by go), '[]'::jsonb)
      from jsonb_array_elements(data->'groups') with ordinality b(g, go)))
 where key = 'leadership';

-- point Resources and Committees at the new toolkit, only if the file is really there
update public.portal_content set data = jsonb_set(data, '{more}', (
    select jsonb_agg(jsonb_set(g, '{items}', (
        select jsonb_agg(case when i->>'title' = 'Committee Chairman Toolkit'
                              then i || jsonb_build_object('file', 'resources/committee-chairman-toolkit-2026-12.pdf') else i end order by io)
          from jsonb_array_elements(g->'items') with ordinality x(i, io))) order by go)
      from jsonb_array_elements(data->'more') with ordinality y(g, go)))
 where key = 'resources'
   and exists (select 1 from storage.objects where bucket_id = 'portal-files' and name = 'resources/committee-chairman-toolkit-2026-12.pdf');
commit;

-- stop the chapter calendar from matching Pink Impact meetings
create or replace function public.calendar_committee(t text, starts timestamp) returns text
language sql immutable as $f$
  select case
    when t ~* 'target\s*1\y' then 'Target 1: Educational Support & Advocacy'
    when t ~* 'target\s*2\y' then 'Target 2: AKA Family Matters'
    when t ~* 'target\s*3\y' then 'Target 3: Health Awareness & Well-Being'
    when t ~* 'target\s*4\y' then 'Target 4: Economic Growth & Success'
    when t ~* 'target\s*5\y' then 'Target 5: Environmental & Sustainability Action'
    when t ~* 'target\s*6\y' then 'Target 6: Arts Advocacy & Cultural Awareness'
    when t ~* 'target\s*7\y' then 'Target 7: The Global Community'
    when t ~* 'economic (wealth|growth)' then 'Target 4: Economic Growth & Success'
    when t ~* 'environment' then 'Target 5: Environmental & Sustainability Action'
    when t ~* 'arts advocacy' then 'Target 6: Arts Advocacy & Cultural Awareness'
    when t ~* 'global community' then 'Target 7: The Global Community'
    when t ~* 'angel pageant' then 'Angel Pageant 2027'
    when t ~* 'prince to king' then 'Prince to King 2027'
    when t ~* 'foster the future' then 'AKA Foster the Future: From Here to Hope'
    when t ~* 'founder' then U&'Founders\2019 Day 2027'
    when t ~* '\yawards?\y' and starts < timestamp '2027-03-01' then 'Awards 2026'
    when t ~* '\yawards?\y' then 'Awards 2027'
    when t ~* 'archive' then 'Archives'
    when t ~* '\yaudit' then 'Audit'
    when t ~* 'basilei' then 'Basilei Council'
    when t ~* 'breakfast club' then 'Breakfast Club'
    when t ~* 'by-?laws' then 'Bylaws'
    when t ~* 'chapter anniversary' then 'Chapter Anniversary'
    when t ~* 'social action' then 'Connection & Social Action'
    when t ~* 'courtesy' then 'Courtesy'
    when t ~* 'decoration' then 'Decorations'
    when t ~* 'family celebration' then 'Family Celebration'
    when t ~* '\yfinance\y' then 'Finance'
    when t ~* 'first responder' then 'First Responders'
    when t ~* 'graphics' then 'Graphics'
    when t ~* 'handbook' then 'Handbook'
    when t ~* 'ivy reflections' then 'Ivy Reflections'
    when t ~* 'leadership dev' then 'Leadership Development'
    when t ~* 'membership' then 'Membership & Mentoring'
    when t ~* 'nominating' then 'Nominating'
    when t ~* 'program committee' then 'Program'
    when t ~* 'protocol' then 'Protocol'
    when t ~* 'publicity' then 'Publicity'
    when t ~* 'risk management' then 'Risk Management/Logistics'
    when t ~* 'scholarship' then 'Scholarship'
    when t ~* 'sisterly relations' then 'Sisterly Relations'
    when t ~* 'spiritual' then 'Spiritual Oversight'
    when t ~* 'standards' then 'Standards'
    when t ~* 'strategic plan' then 'Strategic Plan'
    when t ~* '\ytech(nology)?\y' then 'Technology'
  end
$f$;

-- check: the first two should say true
select not exists (select 1 from public.member_committees where committee ilike 'Pink Impact%')
         and not exists (select 1 from public.portal_content where key = 'leadership' and data::text ilike '%pink impact%') as pink_impact_removed,
       exists (select 1 from public.portal_content where key = 'resources' and data::text like '%toolkit-2026-12.pdf%') as new_toolkit_linked,
       (select count(*) from public.removed_signups) as sign_ups_kept_aside;
