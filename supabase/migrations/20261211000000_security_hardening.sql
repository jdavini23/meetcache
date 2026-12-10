-- Pre-launch security hardening (Dec 2026 audit).
--
-- 1. Least-privilege table grants. Row-level security already blocks these
--    operations, because no policy allows them, but the default Supabase grants
--    left anonymous visitors with select/insert/update/delete on the family
--    tables and signed-in parents with write access to tables only the API
--    (service role) writes. A single permissive policy added later would have
--    exposed them. The browser only ever reads messages and memory uses, and
--    creates or edits its own child profile and conversation; everything else
--    goes through the API.
--
-- 2. Waitlist alert throttle. Anyone can insert into the waitlist with the
--    publishable key, and every insert emails the founder through Resend. A bot
--    filling the form could burn the Resend quota and flood the inbox. Signups
--    are still saved; only the alert email is skipped past the threshold.

-- 1. Grants ------------------------------------------------------------------

revoke all on table
  public.child_profiles,
  public.conversations,
  public.messages,
  public.child_memories,
  public.memory_suggestions,
  public.memory_suggestion_runs,
  public.memory_message_uses,
  public.conversation_summaries,
  public.household_members
from anon;

-- Written only by the API through the service role.
revoke insert, update, delete, truncate, references, trigger on table
  public.messages,
  public.child_memories,
  public.memory_suggestions,
  public.memory_message_uses,
  public.conversation_summaries,
  public.household_members
from authenticated;

-- No policy and no browser use at all.
revoke all on table public.memory_suggestion_runs from authenticated;

-- The browser creates, edits and deletes its own child profile and creates its
-- own conversation (see CacheApp.tsx); RLS policies scope both to the parent.
revoke truncate, references, trigger on table public.child_profiles, public.conversations from authenticated;

-- 2. Waitlist alert throttle ------------------------------------------------

create or replace function private.notify_waitlist_signup()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  webhook_url text;
  webhook_secret text;
  recent_signups integer;
begin
  -- More than 20 signups in 10 minutes is a bot or a viral moment; either way
  -- one email per signup stops being useful. The rows are still saved.
  select count(*) into recent_signups
  from public.waitlist
  where created_at > now() - interval '10 minutes';
  if recent_signups > 20 then
    raise warning 'waitlist signup alert throttled (% signups in 10 minutes)', recent_signups;
    return null;
  end if;

  select decrypted_secret into webhook_url
  from vault.decrypted_secrets where name = 'waitlist_alert_url';
  select decrypted_secret into webhook_secret
  from vault.decrypted_secrets where name = 'waitlist_alert_secret';

  if webhook_url is null or webhook_secret is null then
    return null;
  end if;

  -- pg_net queues the request and sends it after commit, so a slow or failing
  -- endpoint never delays or blocks a signup.
  perform net.http_post(
    url := webhook_url,
    body := jsonb_build_object(
      'email', new.email,
      'source', new.source,
      'utm_source', new.utm_source,
      'utm_medium', new.utm_medium,
      'utm_campaign', new.utm_campaign,
      'created_at', new.created_at
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-waitlist-alert-secret', webhook_secret
    ),
    timeout_milliseconds := 5000
  );

  return null;
exception when others then
  -- An alert is never worth losing a signup over.
  raise warning 'waitlist signup alert skipped: %', sqlerrm;
  return null;
end;
$$;

revoke all on function private.notify_waitlist_signup() from public, anon, authenticated;
