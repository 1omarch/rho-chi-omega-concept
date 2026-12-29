-- Directory photos: ONLY admins can add, change or remove them. Officers can still manage the rest of a card.
-- Sorors already read the pictures. Safe to run again. No private data here.
begin;
drop policy if exists "portal files: directory photo add" on storage.objects;
create policy "portal files: directory photo add" on storage.objects for insert to authenticated
  with check (bucket_id = 'portal-files' and (storage.foldername(name))[1] = 'directory' and public.is_admin());
drop policy if exists "portal files: directory photo delete" on storage.objects;
create policy "portal files: directory photo delete" on storage.objects for delete to authenticated
  using (bucket_id = 'portal-files' and (storage.foldername(name))[1] = 'directory' and public.is_admin());

-- which picture a card shows can only be changed by an admin (or here in the SQL Editor)
create or replace function public.directory_photo_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if (tg_op = 'INSERT' and new.photo_file is not null)
       or (tg_op = 'UPDATE' and new.photo_file is distinct from old.photo_file) then
      raise exception 'Only an admin can change directory photos' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists directory_photo_guard on public.directory;
create trigger directory_photo_guard before insert or update on public.directory
  for each row execute function public.directory_photo_guard();
commit;

-- Check: should say true.
select exists (select 1 from pg_trigger where tgname = 'directory_photo_guard' and not tgisinternal)
   and not exists (select 1 from pg_policies where schemaname = 'storage' and policyname like 'portal files: %'
                    and cmd <> 'SELECT' and policyname not like '%own picture%'
                    and coalesce(qual, '') || coalesce(with_check, '') ~ 'is_officer|has_access\(''roster''')
   as only_admins_change_photos;
