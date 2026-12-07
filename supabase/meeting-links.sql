-- Phase 14: A "Join meeting" button for Zoom / Google Meet, on committee meetings and chapter events.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- Only signed-in sorors can read meetings and events, so only they can see the links.
-- Run this AFTER push.sql (committee meetings) and events.sql.

alter table public.committee_meetings add column if not exists join_url text
  check (join_url is null or (char_length(join_url) <= 500 and join_url ~* '^https://'));
alter table public.chapter_events add column if not exists join_url text
  check (join_url is null or (char_length(join_url) <= 500 and join_url ~* '^https://'));

-- Check: both should say true
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'committee_meetings' and column_name = 'join_url') = 1 as committee_links_ready,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'chapter_events'     and column_name = 'join_url') = 1 as event_links_ready;
