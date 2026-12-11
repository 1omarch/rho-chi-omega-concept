-- Removes the 8th program target completely: its sign-ups, its meetings, and the calendar matching for it.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
delete from public.member_committees where committee like 'Target 8:%';
delete from public.committee_meetings where committee like 'Target 8:%';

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
    when t ~* 'pink impact' then 'Pink Impact 2.0'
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

-- check: both should say true
select not exists (select 1 from public.member_committees where committee like 'Target 8:%') as sign_up_removed,
       not exists (select 1 from public.committee_meetings where committee like 'Target 8:%') as meetings_removed;
