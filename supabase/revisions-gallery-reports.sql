-- Two tester requests. Safe to run again.
-- 1) Gallery: no "Soror" in front of the names under the pictures.
-- 2) Reports & Records: the 2023 and 2024 Event Report forms come off; "2027 Event Report" shows Coming soon.
begin;

update public.gallery_items set sub = regexp_replace(sub, '^Soror\s+', '') where sub ~ '^Soror\s';
update public.gallery_items set caption = regexp_replace(caption, '^Soror\s+(?!of )', '') where caption ~ '^Soror\s+(?!of )';

create or replace function pg_temp.swap_reports(j jsonb) returns jsonb language plpgsql as $$
begin
  if jsonb_typeof(j) = 'object' then
    return coalesce((select jsonb_object_agg(e.key, pg_temp.swap_reports(e.value)) from jsonb_each(j) e), '{}'::jsonb);
  elsif jsonb_typeof(j) = 'array' then
    return coalesce((
      select jsonb_agg(
               case when a.value ->> 'title' = '2024 Event Report Google Form'
                    then '{"title": "2027 Event Report Google Form", "kind": "Form", "soon": true}'::jsonb
                    else pg_temp.swap_reports(a.value) end
               order by a.n)
        from jsonb_array_elements(j) with ordinality a(value, n)
       where coalesce(a.value ->> 'title', '') <> '2023 Event Report Google Form'), '[]'::jsonb);
  end if;
  return j;
end $$;
update public.portal_content set data = pg_temp.swap_reports(data) where key = 'resources';

commit;

-- Check: all three should say true.
select not exists (select 1 from public.gallery_items where sub ~ '^Soror\s') as gallery_names_fixed,
       data::text not like '%2023 Event Report%' and data::text not like '%2024 Event Report%' as old_reports_removed,
       data::text like '%2027 Event Report%' as report_2027_listed
  from public.portal_content where key = 'resources';
