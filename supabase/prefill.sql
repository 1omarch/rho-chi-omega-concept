-- Pre-filled profiles: details the chapter already had are filled in, but stay hidden from other sorors
-- until the soror checks them and taps Confirm on My Profile (or saves her profile).
-- Contains no member data. Safe to re-run. Run it again after profiles.sql if you ever re-run that file.
alter table public.profiles add column if not exists prefilled boolean not null default false;

create or replace function public.get_profiles()
returns table (member_id uuid, full_name text, title text, contact_email text, phone text,
               address text, school text, initiation_year int, initiated_chapter text, photo_file text)
language sql stable security definer set search_path = public as $$
  select m.id, m.full_name, p.title,
         case when p.prefilled and m.id is distinct from public.my_member_id() then null else p.contact_email end,
         case when p.prefilled and m.id is distinct from public.my_member_id() then null else p.phone end,
         case when p.prefilled and m.id is distinct from public.my_member_id() then null else p.address end,
         p.school, p.initiation_year, p.initiated_chapter, p.photo_file
  from public.members m
  left join public.profiles p on p.member_id = m.id
  where m.active and public.is_member();
$$;
revoke all on function public.get_profiles() from public, anon;
grant execute on function public.get_profiles() to authenticated;

-- check: should say true
select exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'prefilled') as ready;
