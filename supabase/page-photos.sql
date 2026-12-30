-- Page photos (Officer Tools > Events & gallery > Page photos). Safe to run again. No private data here.
-- Signed-in sorors can see the choices; ONLY admins can change them
-- and add or delete pictures, only inside portal-files/heroes.
begin;

create table if not exists public.page_photos (
  page       text primary key check (page in ('home', 'calendar', 'events', 'resources', 'committees', 'directory')),
  path       text check (path is null or (char_length(path) between 1 and 120 and position('/' in path) = 0)),
  x          numeric not null default 0.5 check (x between 0 and 1),
  y          numeric not null default 0.5 check (y between 0 and 1),
  zoom       numeric not null default 1   check (zoom between 1 and 3),
  hidden     boolean not null default false,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
-- phones can have their own crop and photo; empty means "same as computers"
alter table public.page_photos
  add column if not exists phone_path text    check (phone_path is null or (char_length(phone_path) between 1 and 120 and position('/' in phone_path) = 0)),
  add column if not exists phone_x    numeric check (phone_x between 0 and 1),
  add column if not exists phone_y    numeric check (phone_y between 0 and 1),
  add column if not exists phone_zoom numeric check (phone_zoom between 1 and 3);
alter table public.page_photos enable row level security;
revoke all on public.page_photos from anon;
grant select, insert, update on public.page_photos to authenticated;

drop policy if exists "page photos: members read" on public.page_photos;
create policy "page photos: members read" on public.page_photos for select to authenticated using (public.is_member());
drop policy if exists "page photos: officers add" on public.page_photos;
create policy "page photos: officers add" on public.page_photos for insert to authenticated with check (public.is_admin());
drop policy if exists "page photos: officers edit" on public.page_photos;
create policy "page photos: officers edit" on public.page_photos for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "portal files: page photo add" on storage.objects;
create policy "portal files: page photo add" on storage.objects for insert to authenticated
  with check (bucket_id = 'portal-files' and (storage.foldername(name))[1] = 'heroes' and public.is_admin());
drop policy if exists "portal files: page photo delete" on storage.objects;
create policy "portal files: page photo delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portal-files' and (storage.foldername(name))[1] = 'heroes' and public.is_admin());

commit;

-- Check: all three should say true.
select to_regclass('public.page_photos') is not null as page_photos_ready,
       (select count(*) from pg_policies
         where (policyname like 'portal files: page photo%' or policyname like 'page photos: officers%')
           and coalesce(qual, '') || coalesce(with_check, '') ~ 'is_admin') = 4 as only_admins_change_page_photos,
       (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'page_photos'
         and column_name in ('phone_path', 'phone_x', 'phone_y', 'phone_zoom')) = 4 as phone_crop_ready;
