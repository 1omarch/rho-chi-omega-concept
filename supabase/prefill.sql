-- Pre-filled profiles: details the chapter already had are filled in and shown in the directory.
-- Each soror is asked to check them and tap Confirm on My Profile (or save her profile).
-- Contains no member data. Safe to re-run. Run it again after profiles.sql if you ever re-run that file.
alter table public.profiles add column if not exists prefilled boolean not null default false;

-- the directory shows pre-filled details right away (the chapter chose this); each soror is still asked to check hers
create or replace function public.get_profiles()
returns table (member_id uuid, full_name text, title text, contact_email text, phone text,
               address text, school text, initiation_year int, initiated_chapter text, photo_file text)
language sql stable security definer set search_path = public as $$
  select m.id, m.full_name, p.title, p.contact_email, p.phone, p.address, p.school,
         p.initiation_year, p.initiated_chapter, p.photo_file
  from public.members m
  left join public.profiles p on p.member_id = m.id
  where m.active and public.is_member();
$$;
revoke all on function public.get_profiles() from public, anon;
grant execute on function public.get_profiles() to authenticated;

-- check: should say true
select exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'prefilled') as ready;
