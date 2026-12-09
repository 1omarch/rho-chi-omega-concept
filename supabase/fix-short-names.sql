-- Gives a first name to roster entries that only have a last name (for example "Bolton"),
-- but only when the chapter directory has a card with that last name AND that first name appears in her email address.
-- Anything it cannot match with confidence is left alone and listed at the end, with her email, so it can be fixed by hand.
-- Safe to re-run. Contains no member data.
update public.members m
set full_name = d.display_name
from public.directory d
where m.active and m.full_name !~ '\s'
  and lower(d.last_name) = lower(m.full_name)
  and length(d.first_name) >= 3
  and split_part(m.email, '@', 1) ilike '%' || regexp_replace(d.first_name, '[^A-Za-z]', '', 'g') || '%'
  and (select count(*) from public.directory x
        where lower(x.last_name) = lower(m.full_name) and length(x.first_name) >= 3
          and split_part(m.email, '@', 1) ilike '%' || regexp_replace(x.first_name, '[^A-Za-z]', '', 'g') || '%') = 1;

-- check: names still missing a first name, with the email to help you recognise her
select full_name, email from public.members where active and full_name !~ '\s' order by full_name;
