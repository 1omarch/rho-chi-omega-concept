-- Resources that are being updated show "Coming soon" instead of opening an out-of-date page. Safe to run again.
-- To bring one back later, remove its "soon" mark and give it the new file.
begin;
create or replace function pg_temp.mark_soon(j jsonb) returns jsonb language plpgsql as $$
begin
  if jsonb_typeof(j) = 'object' then
    if j ->> 'title' in ('Process and Results', 'Chapter Handbook', 'Workshop Presentations', 'External Audit Reports') then
      return j || '{"soon": true}'::jsonb;
    end if;
    return coalesce((select jsonb_object_agg(e.key, pg_temp.mark_soon(e.value)) from jsonb_each(j) e), '{}'::jsonb);
  elsif jsonb_typeof(j) = 'array' then
    return coalesce((select jsonb_agg(pg_temp.mark_soon(a.value) order by a.n) from jsonb_array_elements(j) with ordinality a(value, n)), '[]'::jsonb);
  end if;
  return j;
end $$;
update public.portal_content set data = pg_temp.mark_soon(data) where key = 'resources';
commit;

-- Check: should say 4 or more.
select (length(data::text) - length(replace(data::text, '"soon"', ''))) / 6 as marked_coming_soon
  from public.portal_content where key = 'resources';
