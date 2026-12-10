-- Phase 16: phone notifications for new messages, for sorors who turn them on.
-- Run once: Supabase dashboard > SQL Editor > New query > paste all of this > Run. Safe to re-run. Contains no member data.
-- Run AFTER messages.sql and push.sql.

-- off until a soror turns it on herself
alter table public.members add column if not exists message_alerts boolean not null default false;

create or replace function public.my_message_alerts() returns boolean
language sql stable security definer set search_path = public as $f$
  select coalesce((select message_alerts from public.members where id = public.my_member_id()), false);
$f$;

create or replace function public.set_message_alerts(wanted boolean) returns boolean
language plpgsql security definer set search_path = public as $f$
begin
  if not public.is_member() then raise exception 'Please sign in.'; end if;
  update public.members set message_alerts = coalesce(wanted, false) where id = public.my_member_id();
  return coalesce(wanted, false);
end $f$;

revoke all on function public.my_message_alerts() from public, anon;
revoke all on function public.set_message_alerts(boolean) from public, anon;
grant execute on function public.my_message_alerts() to authenticated;
grant execute on function public.set_message_alerts(boolean) to authenticated;

-- When a message is sent, queue a notification for each other person in the chat who turned this on.
-- It never says who wrote or what was written, and there is at most one every 2 minutes.
create or replace function public.messages_alert() returns trigger
language plpgsql security definer set search_path = public as $f$
begin
  begin
    insert into public.notifications (title, body, url, audience)
    select 'New message', 'You have a new message in the member portal.', 'portal-profile.html#messages', 'member:' || cm.member_id::text
      from public.conversation_members cm
      join public.members m on m.id = cm.member_id
     where cm.conversation_id = new.conversation_id
       and cm.member_id is distinct from new.sender_id
       and m.active and m.message_alerts
       and not exists (select 1 from public.notifications n
                        where n.audience = 'member:' || cm.member_id::text and n.title = 'New message'
                          and n.created_at > now() - interval '2 minutes');
  exception when others then
    null;   -- a notification problem must never stop a message from sending
  end;
  return new;
end $f$;
drop trigger if exists messages_alert on public.messages;
create trigger messages_alert after insert on public.messages
  for each row execute function public.messages_alert();

-- Check: both should say true
select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'members' and column_name = 'message_alerts') as setting_ready,
       exists (select 1 from pg_trigger where tgname = 'messages_alert') as alerts_ready;
