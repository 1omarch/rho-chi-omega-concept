-- Removes a leading "Soror " from roster names (contacts files often have it), so the directory, profile and
-- photo matching use the plain name. Safe to re-run. Contains no member data.
update public.members
set full_name = btrim(regexp_replace(full_name, '^\s*soror\s+', '', 'i'))
where full_name ~* '^\s*soror\s+';

-- check: names with only one word are shown here, so a first name can be added by hand
select full_name from public.members where active and full_name !~ '\s' order by full_name;
