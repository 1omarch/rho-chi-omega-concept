-- Directory: inactive sorors are hidden, never deleted.
-- A soror on the roster is hidden while she is Inactive there. A card with no roster entry has its own "inactive" mark;
-- adding her to the roster (or marking her Active) under the same name shows the card again.
alter table public.directory add column if not exists inactive boolean not null default false;

create or replace function public.directory_show_again() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.active then
    update public.directory d set inactive = false,
           member_id = case when exists (select 1 from public.directory x where x.member_id = new.id) then d.member_id else new.id end
     where d.inactive and d.member_id is null and lower(trim(d.display_name)) = lower(trim(new.full_name));
  end if;
  return new;
end $$;
revoke all on function public.directory_show_again() from public, anon, authenticated;

drop trigger if exists directory_show_again on public.members;
create trigger directory_show_again after insert or update of active, full_name on public.members
  for each row execute function public.directory_show_again();
