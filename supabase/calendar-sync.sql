-- Phase 15: Committee meetings come straight from the chapter's public Google Calendar, checked every hour.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- Run AFTER push.sql (committee meetings) and meeting-links.sql (join links).
--
-- How a calendar entry finds its committee: by the words in its title (see calendar_committee below).
-- To add or change a committee name, edit that list and run this whole file again.

create extension if not exists http with schema extensions;

-- calendar_key marks the meetings that came from the calendar. Meetings added on the website have none.
alter table public.committee_meetings add column if not exists calendar_key text;
create unique index if not exists committee_meetings_calendar_key on public.committee_meetings (calendar_key);

-- A calendar date and time, in Central time. All-day entries give nothing (they are not meetings).
create or replace function public.ics_central(params text, val text) returns timestamp
language plpgsql stable as $f$
declare t timestamp; zone text;
begin
  if val is null or val !~ '^[0-9]{8}T[0-9]{6}Z?$' then return null; end if;
  t := make_timestamp(substr(val, 1, 4)::int, substr(val, 5, 2)::int, substr(val, 7, 2)::int,
                      substr(val, 10, 2)::int, substr(val, 12, 2)::int, substr(val, 14, 2)::int);
  if val like '%Z' then return (t at time zone 'UTC') at time zone 'America/Chicago'; end if;
  zone := coalesce(substring(params from 'TZID=((?:America|US)/[A-Za-z_]+)'), 'America/Chicago');
  return (t at time zone zone) at time zone 'America/Chicago';
end $f$;

-- Which committee a calendar title belongs to. Nothing = not a committee on the list.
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
    when t ~* 'target\s*8\y' then 'Target 8: Undergraduate Impact Program'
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

-- Reads the calendar file and lists every entry between two dates, including each date of a repeating meeting.
create or replace function public.calendar_events(ics text, from_day date, to_day date)
returns table (cal_key text, title text, starts timestamp, location text, join_url text)
language sql stable as $f$
  with chunks as (
    select split_part(s.chunk, E'\nEND:VEVENT', 1) as e
      from unnest(string_to_array(regexp_replace(replace(ics, E'\r', ''), E'\n[ \t]', '', 'g'), 'BEGIN:VEVENT'))
           with ordinality as s(chunk, n)
     where s.n > 1
  ),
  parts as (
    select e,
           substring(e from '(?n)^UID:(.*)$') as uid,
           replace(replace(replace(coalesce(substring(e from '(?n)^SUMMARY[^:]*:(.*)$'), ''), '\n', ' '), '\,', ','), '\;', ';') as summary,
           public.ics_central(substring(e from '(?n)^DTSTART([^:]*):'), substring(e from '(?n)^DTSTART[^:]*:([0-9TZ]+)')) as local_start,
           public.ics_central(substring(e from '(?n)^RECURRENCE-ID([^:]*):'), substring(e from '(?n)^RECURRENCE-ID[^:]*:([0-9TZ]+)'))::date as moved_from,
           substring(e from '(?n)^RRULE:(.*)$') as rr,
           coalesce(substring(e from '(?n)^STATUS:(.*)$'), '') as status,
           replace(replace(replace(coalesce(substring(e from '(?n)^LOCATION[^:]*:(.*)$'), ''), '\n', ' '), '\,', ','), '\;', ';') as place,
           replace(coalesce(substring(e from '(?n)^DESCRIPTION[^:]*:(.*)$'), ''), '&amp;', '&') as about
      from chunks
  ),
  ev as (
    select e, uid, btrim(summary) as summary, local_start, moved_from, rr,
           (status = 'CANCELLED' or summary ~* '^\s*cancel') as cancelled,
           case when place ~* '^\s*https?://' then null else nullif(btrim(place), '') end as place,
           rtrim(substring(place || ' ' || about from '(https://[A-Za-z0-9.-]*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com)/[^ <>"''\\]+)'), '.,);') as link
      from parts
     where uid is not null
  ),
  skipped as materialized (
    -- dates removed from a repeating meeting, and dates that were moved somewhere else
    select ev.uid, public.ics_central(m.g[1], u.v)::date as day
      from ev
     cross join lateral regexp_matches(ev.e, '^EXDATE([^:]*):([0-9TZ,]+)', 'gn') as m(g)
     cross join lateral unnest(string_to_array(m.g[2], ',')) as u(v)
    union
    select uid, moved_from from ev where moved_from is not null
  ),
  series as (
    select uid, summary, place, link, local_start,
           substring(rr from 'FREQ=([A-Z]+)') as freq,
           coalesce(substring(rr from 'INTERVAL=([0-9]+)')::int, 1) as every,
           case when substring(rr from 'UNTIL=([0-9TZ]+)') ~ '^[0-9]{8}$' then to_date(substring(rr from 'UNTIL=([0-9TZ]+)'), 'YYYYMMDD')
                else public.ics_central('', substring(rr from 'UNTIL=([0-9TZ]+)'))::date end as last_day,
           substring(rr from 'COUNT=([0-9]+)')::int as times,
           string_to_array(substring(rr from 'BYDAY=([0-9A-Z,+-]+)'), ',') as byday,
           string_to_array(substring(rr from 'BYMONTHDAY=([0-9,-]+)'), ',') as bymonthday
      from ev
     where rr is not null and moved_from is null and local_start is not null and not cancelled
  ),
  days as (
    select s.*, g.d::date as day,
           (array['SU','MO','TU','WE','TH','FR','SA'])[extract(dow from g.d)::int + 1] as code,
           extract(day from g.d)::int as dom,
           extract(day from (date_trunc('month', g.d) + interval '1 month' - interval '1 day'))::int as month_len
      from series s
     cross join lateral generate_series(s.local_start::date::timestamp,
                                        least(coalesce(s.last_day, to_day), to_day)::timestamp,
                                        interval '1 day') as g(d)
     where coalesce(s.last_day, to_day) >= from_day
  ),
  hits as (
    select d.*, row_number() over (partition by d.uid, d.local_start order by d.day) as n
      from days d
     where case d.freq
             when 'DAILY' then (d.day - d.local_start::date) % d.every = 0
             when 'WEEKLY' then ((date_trunc('week', d.day::timestamp)::date - date_trunc('week', d.local_start)::date) / 7) % d.every = 0
                  and d.code = any (coalesce(d.byday, array[(array['SU','MO','TU','WE','TH','FR','SA'])[extract(dow from d.local_start)::int + 1]]))
             when 'MONTHLY' then ((extract(year from d.day)::int - extract(year from d.local_start)::int) * 12
                                  + extract(month from d.day)::int - extract(month from d.local_start)::int) % d.every = 0
                  and case
                        when d.byday is not null then
                             (((d.dom - 1) / 7 + 1)::text || d.code) = any (d.byday)
                          or ((-((d.month_len - d.dom) / 7 + 1))::text || d.code) = any (d.byday)
                        when d.bymonthday is not null then d.dom::text = any (d.bymonthday)
                        else d.dom = extract(day from d.local_start)::int
                      end
             when 'YEARLY' then to_char(d.day, 'MMDD') = to_char(d.local_start, 'MMDD')
             else false
           end
  ),
  everything as (
    -- repeating meetings
    select h.uid || '/' || to_char(h.day, 'YYYYMMDD') as cal_key, h.summary as title, h.day + h.local_start::time as starts, h.place as location, h.link as join_url
      from hits h
     where (h.times is null or h.n <= h.times)
       and not exists (select 1 from skipped x where x.uid = h.uid and x.day = h.day)
    union all
    -- one-time meetings, and single dates of a repeating meeting that were changed
    select ev.uid || coalesce('/' || to_char(ev.moved_from, 'YYYYMMDD'), ''), ev.summary, ev.local_start, ev.place, ev.link
      from ev
     where ev.rr is null and ev.local_start is not null and not ev.cancelled
  )
  select * from everything where everything.starts::date between from_day and to_day
$f$;

-- Copies the next six months of committee meetings into the website, and removes ones taken off the calendar.
create or replace function public.sync_chapter_calendar() returns jsonb
language plpgsql security definer set search_path = public, extensions as $f$
declare
  page record;
  listed jsonb;
  keep jsonb;
  today date := (now() at time zone 'America/Chicago')::date;
begin
  begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '30000'); exception when others then null; end;
  select status, content into page from extensions.http_get('https://calendar.google.com/calendar/ical/rhochiomega1908%40gmail.com/public/basic.ics');
  if page.status <> 200 or position('BEGIN:VCALENDAR' in page.content) = 0 then
    raise exception 'The calendar could not be read (status %)', page.status;
  end if;

  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) into listed from (
    select e.cal_key, e.title, (e.starts at time zone 'America/Chicago') as starts_at, e.location, e.join_url,
           public.calendar_committee(e.title, e.starts) as committee,
           (e.title ~* '(committee|committe|meeting|council|target)' or e.join_url is not null) as is_meeting
      from public.calendar_events(page.content, today - 1, today + 180) e
     where e.title <> ''
  ) x;
  if jsonb_array_length(listed) = 0 then
    raise exception 'The calendar came back empty, so nothing was changed';
  end if;

  -- one meeting per committee per time, even if the calendar lists it twice
  select coalesce(jsonb_agg(to_jsonb(y)), '[]'::jsonb) into keep from (
    select distinct on (w.committee, w.starts_at) w.*
      from jsonb_to_recordset(listed) as w(cal_key text, title text, starts_at timestamptz, location text, join_url text, committee text, is_meeting boolean)
     where w.committee is not null and w.is_meeting
     order by w.committee, w.starts_at, (w.join_url is null), w.cal_key
  ) y;

  delete from public.committee_meetings m
   where m.calendar_key is not null and m.starts_at > now()
     and not exists (select 1 from jsonb_to_recordset(keep) as k(cal_key text) where k.cal_key = m.calendar_key);

  insert into public.committee_meetings (committee, title, starts_at, location, join_url, calendar_key)
  select k.committee, left(k.title, 120), k.starts_at, left(k.location, 200),
         case when char_length(k.join_url) <= 500 then k.join_url end, k.cal_key
    from (select distinct on (j.cal_key) j.*
            from jsonb_to_recordset(keep) as j(cal_key text, title text, starts_at timestamptz, location text, join_url text, committee text)
           order by j.cal_key, j.starts_at) k
   where not exists (select 1 from public.committee_meetings m
                      where m.calendar_key is null and m.committee = k.committee and m.starts_at = k.starts_at)
  on conflict (calendar_key) do update set
    committee = excluded.committee, title = excluded.title, starts_at = excluded.starts_at, location = excluded.location,
    join_url = coalesce(excluded.join_url, committee_meetings.join_url);

  return jsonb_build_object(
    'meetings', (select count(*) from public.committee_meetings where calendar_key is not null and starts_at > now()),
    'committees', (select count(distinct committee) from public.committee_meetings where calendar_key is not null and starts_at > now()),
    'not_matched', coalesce((select string_agg(distinct w.title, '; ')
                               from jsonb_to_recordset(listed) as w(title text, starts_at timestamptz, committee text, is_meeting boolean)
                              where w.committee is null and w.is_meeting and w.starts_at > now()), 'none'));
end $f$;

revoke all on function public.sync_chapter_calendar() from public, anon, authenticated;
revoke all on function public.calendar_events(text, date, date) from public, anon, authenticated;

-- every hour, at 17 minutes past
select cron.schedule('rco-calendar-sync', '17 * * * *', 'select public.sync_chapter_calendar()');

-- do the first copy now, and show what happened
with r as (select public.sync_chapter_calendar() as j)
select j->>'meetings' as meetings_added, j->>'committees' as committees_with_meetings, j->>'not_matched' as not_matched_to_a_committee from r;
