-- Directory photos: officers with the Roster tool (and admins) can add pictures in portal-files/directory and tidy up
-- the ones they replaced. Sorors already read them. Safe to run again. No private data here.
begin;
drop policy if exists "portal files: directory photo add" on storage.objects;
create policy "portal files: directory photo add" on storage.objects for insert to authenticated
  with check (bucket_id = 'portal-files' and (storage.foldername(name))[1] = 'directory' and public.has_access('roster'));
drop policy if exists "portal files: directory photo delete" on storage.objects;
create policy "portal files: directory photo delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portal-files' and (storage.foldername(name))[1] = 'directory' and public.has_access('roster'));
commit;

-- Check: should say true.
select count(*) = 2 as officers_can_change_photos from pg_policies where policyname like 'portal files: directory photo%';
