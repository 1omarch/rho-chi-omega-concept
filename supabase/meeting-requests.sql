-- Phase 21: Event / Committee Meeting Request form.
-- Run AFTER access.sql, events.sql and feedback.sql.
-- Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
--
--   * Any soror can ask for a meeting or event date. Her name and email are added automatically.
--   * Officers with the "Events & flyers" tool (and admins) see every request and approve or decline it.
--   * Only the sender and those officers can open a request or its flyer.
--   * Requests are deleted a year after the requested date (change 365 in Table Editor > retention_rules > meeting_requests).

create table if not exists public.meeting_requests (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null references public.members(id) on delete cascade,
  title           text not null check (char_length(btrim(title)) between 1 and 100),
  committees      text[] not null check (cardinality(committees) between 1 and 45),
  request_type    text not null check (char_length(request_type) <= 90),
  format          text not null check (char_length(format) <= 60),
  req_date        date not null,
  start_time      text not null check (start_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  end_time        text not null check (end_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  repeats         text check (char_length(repeats) <= 200),
  send_invite     boolean not null default false,
  location        text check (char_length(location) <= 400),
  invitees        text check (char_length(invitees) <= 400),
  register_online boolean not null default false,
  flyer_path      text,
  flyer_name      text check (char_length(flyer_name) <= 200),
  alt_date        date,
  alt_time        text check (alt_time is null or alt_time ~ '^[0-2][0-9]:[0-5][0-9]$'),
  status          text not null default 'waiting' check (status in ('waiting', 'approved', 'declined')),
  officer_note    text check (char_length(officer_note) <= 300),
  created_at      timestamptz not null default now()
);

alter table public.meeting_requests add column if not exists requester_name  text check (char_length(requester_name) <= 120);
alter table public.meeting_requests add column if not exists requester_email text check (char_length(requester_email) <= 160);

alter table public.meeting_requests enable row level security;
revoke all on public.meeting_requests from anon, authenticated;
grant select, insert, delete on public.meeting_requests to authenticated;
grant update (status, officer_note) on public.meeting_requests to authenticated;
grant select, delete on public.meeting_requests to service_role;

drop policy if exists "requests: read own or events" on public.meeting_requests;
create policy "requests: read own or events" on public.meeting_requests for select to authenticated
  using (member_id = public.my_member_id() or public.has_access('events'));
drop policy if exists "requests: send" on public.meeting_requests;
create policy "requests: send" on public.meeting_requests for insert to authenticated
  with check (member_id = public.my_member_id() and status = 'waiting' and officer_note is null
              and (flyer_path is null or flyer_path like public.my_member_id()::text || '/%'));
drop policy if exists "requests: decide" on public.meeting_requests;
create policy "requests: decide" on public.meeting_requests for update to authenticated
  using (public.has_access('events')) with check (public.has_access('events'));
drop policy if exists "requests: remove" on public.meeting_requests;
create policy "requests: remove" on public.meeting_requests for delete to authenticated
  using (public.has_access('events') or (member_id = public.my_member_id() and status = 'waiting'));

-- the officers' list: each request with who sent it
create or replace function public.meeting_requests_inbox()
returns setof jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(r) || jsonb_build_object('full_name', coalesce(m.full_name, m.email), 'email', m.email)
    from public.meeting_requests r join public.members m on m.id = r.member_id
   where public.has_access('events')
   order by (r.status = 'waiting') desc, r.req_date, r.start_time
   limit 300;
$$;
revoke all on function public.meeting_requests_inbox() from public, anon;
grant execute on function public.meeting_requests_inbox() to authenticated;

-- what else is already asked for on a day, so two meetings are not booked on top of each other
create or replace function public.meeting_day(p_date date)
returns table (title text, start_time text, end_time text, status text)
language sql stable security definer set search_path = public as $$
  select r.title, r.start_time, r.end_time, r.status
    from public.meeting_requests r
   where public.is_member() and r.req_date = p_date and r.status in ('waiting', 'approved')
  union all
  select e.title, e.start_time, e.end_time, 'approved'
    from public.chapter_events e
   where public.is_member() and e.event_date = p_date
   order by 2;
$$;
revoke all on function public.meeting_day(date) from public, anon;
grant execute on function public.meeting_day(date) to authenticated;

-- private place for flyers: each soror has her own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('request-flyers', 'request-flyers', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "request flyers: send" on storage.objects;
create policy "request flyers: send" on storage.objects for insert to authenticated
  with check (bucket_id = 'request-flyers' and (storage.foldername(name))[1] = public.my_member_id()::text);
drop policy if exists "request flyers: read" on storage.objects;
create policy "request flyers: read" on storage.objects for select to authenticated
  using (bucket_id = 'request-flyers' and ((storage.foldername(name))[1] = public.my_member_id()::text or public.has_access('events')));
drop policy if exists "request flyers: remove" on storage.objects;
create policy "request flyers: remove" on storage.objects for delete to authenticated
  using (bucket_id = 'request-flyers' and ((storage.foldername(name))[1] = public.my_member_id()::text or public.has_access('events')));

create or replace function public.meeting_requests_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.flyer_path is not null then
    insert into public.storage_purge_queue (path, bucket) values (old.flyer_path, 'request-flyers') on conflict do nothing;
  end if;
  return old;
end $$;
drop trigger if exists meeting_requests_after_delete on public.meeting_requests;
create trigger meeting_requests_after_delete after delete on public.meeting_requests
  for each row execute function public.meeting_requests_after_delete();

insert into public.retention_rules (key, keep_days, note) values
  ('meeting_requests', 365, 'Event and meeting requests, counted from the requested date')
on conflict (key) do nothing;

create or replace function public.purge_meeting_requests()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.meeting_requests where req_date < current_date - public.retention_days('meeting_requests', 365);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.purge_meeting_requests() from public, anon, authenticated;
select cron.schedule('rco-meeting-requests', '33 4 * * *', 'select public.purge_meeting_requests()');
