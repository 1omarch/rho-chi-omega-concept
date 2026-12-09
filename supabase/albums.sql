-- Phase 15: "In Case You Missed It" photo albums on Portal Home.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
--
-- HOW IT WORKS
--   * An officer with the Gallery tool pastes a Google Photos share link, a title, the event date and (optionally) a cover picture.
--   * Signed-in sorors see it as a picture tile on Portal Home. It is never on the public site.
--   * The tile and its cover picture are removed 60 days after the event date
--     (change the 60 in Table Editor > retention_rules > albums). The photos themselves stay in Google Photos.
-- Run this AFTER events.sql and access.sql.

create table if not exists public.photo_albums (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(btrim(title)) between 1 and 100),
  event_date  date not null,
  album_url   text not null check (char_length(album_url) <= 500 and album_url ~* '^https://'),
  cover_path  text,                                            -- picture in the private bucket album-covers
  created_by  uuid references public.members(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists photo_albums_date_idx on public.photo_albums (event_date desc);
alter table public.photo_albums enable row level security;
revoke all on public.photo_albums from anon, authenticated;
grant select, insert, update, delete on public.photo_albums to authenticated;

drop policy if exists "albums: members read"   on public.photo_albums;
drop policy if exists "albums: officers add"    on public.photo_albums;
drop policy if exists "albums: officers change" on public.photo_albums;
drop policy if exists "albums: officers delete" on public.photo_albums;
create policy "albums: members read"    on public.photo_albums for select to authenticated using (public.is_member());
create policy "albums: officers add"    on public.photo_albums for insert to authenticated
  with check (public.has_access('gallery') and created_by = public.my_member_id());
create policy "albums: officers change" on public.photo_albums for update to authenticated
  using (public.has_access('gallery')) with check (public.has_access('gallery'));
create policy "albums: officers delete" on public.photo_albums for delete to authenticated using (public.has_access('gallery'));

-- Cover pictures: a PRIVATE bucket, so only signed-in sorors can see them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('album-covers', 'album-covers', false, 2097152, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "album covers: members see"     on storage.objects;
drop policy if exists "album covers: officers add"    on storage.objects;
drop policy if exists "album covers: officers remove" on storage.objects;
create policy "album covers: members see" on storage.objects for select to authenticated
  using (bucket_id = 'album-covers' and public.is_member());
create policy "album covers: officers add" on storage.objects for insert to authenticated
  with check (bucket_id = 'album-covers' and public.has_access('gallery'));
create policy "album covers: officers remove" on storage.objects for delete to authenticated
  using (bucket_id = 'album-covers' and public.has_access('gallery'));

-- When an album is removed, queue its cover picture for deletion
create or replace function public.photo_albums_after_delete()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.cover_path is not null then
    insert into public.storage_purge_queue (path, bucket) values (old.cover_path, 'album-covers') on conflict do nothing;
  end if;
  return old;
end $$;
drop trigger if exists photo_albums_after_delete on public.photo_albums;
create trigger photo_albums_after_delete after delete on public.photo_albums
  for each row execute function public.photo_albums_after_delete();

-- Nightly clean-up
insert into public.retention_rules (key, keep_days, note) values
  ('albums', 60, 'Photo album tiles and cover pictures, counted from the event date')
on conflict (key) do nothing;

create or replace function public.purge_albums()
returns jsonb language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.photo_albums where event_date < current_date - public.retention_days('albums', 60);
  get diagnostics n = row_count;
  return jsonb_build_object('deleted', n);
end $$;
revoke all on function public.purge_albums() from public, anon, authenticated;
select cron.schedule('rco-albums', '58 3 * * *', 'select public.purge_albums()');

-- Check: all three should say true
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'photo_albums') = 1 as album_table_ready,
       (select count(*) from storage.buckets where id = 'album-covers') = 1 as cover_bucket_ready,
       (select count(*) from cron.job where jobname = 'rco-albums') = 1 as nightly_cleanup_ready;
