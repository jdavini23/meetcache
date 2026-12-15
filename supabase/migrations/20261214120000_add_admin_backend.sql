-- Founder admin page (/admin): read-only views over the waitlist, funnel,
-- families and chat usage, plus one write (grant waitlist access).
--
-- Access model:
--   Every function here is security definer and executable by service_role
--   only. The API calls them after checking the signed-in user's email against
--   ADMIN_EMAILS, so the browser gets no new database rights.
--   Privacy line: nothing here returns chat or memory content, child routines,
--   challenges or notes. Families are shown as counts and dates.
--   Writes and family lookups are recorded in private.admin_audit_log.

create schema if not exists private;

create table if not exists private.admin_audit_log (
  id bigint generated always as identity primary key,
  admin_email text not null check (char_length(admin_email) between 3 and 320),
  action text not null check (action in ('grant_waitlist_access', 'family_lookup')),
  target text check (target is null or char_length(target) <= 320),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx on private.admin_audit_log (created_at desc);

revoke all on private.admin_audit_log from public, anon, authenticated;
grant select, insert on private.admin_audit_log to service_role;

-- The funnel row (private.cache_funnel already leaves out internal emails).
create or replace function public.admin_funnel()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select to_jsonb(f) from private.cache_funnel f), '{}'::jsonb);
$$;

-- Waitlist rows, pending first, then newest. is_internal marks the founder's
-- test addresses so the page can tag or hide them.
create or replace function public.admin_waitlist(p_limit integer default 200)
returns table (
  email text,
  joined_at timestamptz,
  source text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  use_case_signal text,
  partner_signal text,
  access_granted_at timestamptz,
  invite_sent_at timestamptz,
  has_account boolean,
  is_internal boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.email,
    w.created_at,
    w.source,
    w.utm_source,
    w.utm_medium,
    w.utm_campaign,
    w.use_case_signal,
    w.partner_signal,
    w.access_granted_at,
    w.invite_sent_at,
    exists (select 1 from auth.users u where lower(u.email) = w.email),
    exists (select 1 from private.internal_emails i where i.email = w.email)
  from public.waitlist w
  order by (w.access_granted_at is null) desc, w.created_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 1000);
$$;

-- Approve one waitlist email. Setting access_granted_at fires the existing
-- notify_waitlist_approved trigger, which emails the invite. Already-approved
-- rows are left alone so a double click never re-sends.
create or replace function public.admin_grant_waitlist_access(p_admin_email text, p_email text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_email text := lower(trim(p_email));
  granted_at timestamptz;
begin
  if p_admin_email is null or char_length(trim(p_admin_email)) < 3 then
    raise exception 'admin email is required';
  end if;
  if target_email is null or target_email = '' then
    raise exception 'email is required';
  end if;

  select w.access_granted_at into granted_at from public.waitlist w where w.email = target_email for update;
  if not found then
    return 'not_found';
  end if;
  if granted_at is not null then
    return 'already_granted';
  end if;

  update public.waitlist set access_granted_at = now() where email = target_email;
  insert into private.admin_audit_log (admin_email, action, target)
  values (lower(trim(p_admin_email)), 'grant_waitlist_access', target_email);
  return 'granted';
end;
$$;

-- One family at a glance, found by either parent's email. Counts and dates
-- only: no chat, memory or profile text beyond the child's nickname and age.
create or replace function public.admin_family_lookup(p_admin_email text, p_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_email text := lower(trim(p_email));
  target_user auth.users%rowtype;
  target_household uuid;
  result jsonb;
begin
  if p_admin_email is null or char_length(trim(p_admin_email)) < 3 then
    raise exception 'admin email is required';
  end if;
  if target_email is null or target_email = '' then
    raise exception 'email is required';
  end if;

  insert into private.admin_audit_log (admin_email, action, target)
  values (lower(trim(p_admin_email)), 'family_lookup', target_email);

  select * into target_user from auth.users u where lower(u.email) = target_email limit 1;
  if target_user.id is not null then
    select m.household_id into target_household from public.household_members m where m.user_id = target_user.id;
  end if;

  result := jsonb_build_object(
    'email', target_email,
    'is_internal', exists (select 1 from private.internal_emails i where i.email = target_email),
    'waitlist', (
      select jsonb_build_object(
        'joined_at', w.created_at,
        'source', w.source,
        'utm_source', w.utm_source,
        'access_granted_at', w.access_granted_at,
        'invite_sent_at', w.invite_sent_at
      )
      from public.waitlist w where w.email = target_email
    ),
    'account', case when target_user.id is null then null else jsonb_build_object(
      'created_at', target_user.created_at,
      'signed_in_at', target_user.email_confirmed_at,
      'last_sign_in_at', target_user.last_sign_in_at
    ) end,
    'household', case when target_household is null then null else jsonb_build_object(
      'created_at', (select h.created_at from public.households h where h.id = target_household),
      'members', coalesce((
        select jsonb_agg(jsonb_build_object(
          'email', lower(u.email),
          'role', m.role,
          'joined_at', m.created_at,
          'last_sign_in_at', u.last_sign_in_at,
          'parent_messages', (select count(*) from public.messages msg where msg.user_id = m.user_id and msg.role = 'parent'),
          'last_message_at', (select max(msg.created_at) from public.messages msg where msg.user_id = m.user_id and msg.role = 'parent'),
          'active_days', (select count(distinct (msg.created_at at time zone 'utc')::date) from public.messages msg where msg.user_id = m.user_id and msg.role = 'parent'),
          'messages_today', coalesce((select q.request_count from public.chat_daily_quotas q where q.user_id = m.user_id and q.quota_date = current_date), 0)
        ) order by m.created_at)
        from public.household_members m
        join auth.users u on u.id = m.user_id
        where m.household_id = target_household
      ), '[]'::jsonb),
      'open_invite', (
        select jsonb_build_object('email', i.email, 'created_at', i.created_at, 'expires_at', i.expires_at)
        from public.household_invites i
        where i.household_id = target_household and i.accepted_at is null and i.revoked_at is null
        limit 1
      ),
      'children', coalesce((
        select jsonb_agg(jsonb_build_object(
          'nickname', c.nickname,
          'birth_month', c.birth_month,
          'birth_year', c.birth_year,
          'created_at', c.created_at,
          'saved_memories', (select count(*) from public.child_memories cm where cm.child_profile_id = c.id)
        ) order by c.created_at)
        from public.child_profiles c where c.household_id = target_household
      ), '[]'::jsonb),
      'care_guides', (select count(*) from public.care_guides g where g.household_id = target_household)
    ) end
  );

  return result;
end;
$$;

-- Chat usage for the last p_days days (UTC). Reply time is measured from the
-- parent's message to the saved reply, the same span the chat latency work used.
-- p_daily_cap is the cap the API enforces today, so "near cap" matches the app.
create or replace function public.admin_chat_usage(p_days integer default 14, p_daily_cap integer default 100, p_include_internal boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with params as (
    select
      least(greatest(coalesce(p_days, 14), 1), 90) as days,
      greatest(coalesce(p_daily_cap, 100), 1) as cap
  ),
  included_users as (
    select u.id as user_id, lower(u.email) as email
    from auth.users u
    where coalesce(p_include_internal, false)
      or not exists (select 1 from private.internal_emails i where i.email = lower(u.email))
  ),
  window_messages as (
    select m.*
    from public.messages m
    join included_users iu on iu.user_id = m.user_id
    where m.created_at >= (current_date - ((select days from params) - 1))::timestamptz
  ),
  replies as (
    select
      (p.created_at at time zone 'utc')::date as day,
      extract(epoch from (a.created_at - p.created_at)) as seconds
    from window_messages a
    join public.messages p on p.id = a.in_reply_to
    where a.role = 'assistant' and coalesce(a.response_status, 'completed') = 'completed'
  ),
  days as (
    select generate_series(current_date - ((select days from params) - 1), current_date, interval '1 day')::date as day
  ),
  per_day as (
    select
      d.day,
      (select count(*) from window_messages m where m.role = 'parent' and (m.created_at at time zone 'utc')::date = d.day) as parent_messages,
      (select count(distinct m.user_id) from window_messages m where m.role = 'parent' and (m.created_at at time zone 'utc')::date = d.day) as active_parents,
      (select count(*) from window_messages m where m.role = 'parent' and m.response_status = 'failed' and (m.created_at at time zone 'utc')::date = d.day) as failed_replies,
      (select round((percentile_cont(0.5) within group (order by r.seconds))::numeric, 1) from replies r where r.day = d.day) as median_reply_seconds,
      (select round((percentile_cont(0.9) within group (order by r.seconds))::numeric, 1) from replies r where r.day = d.day) as p90_reply_seconds
    from days d
  )
  select jsonb_build_object(
    'days', (select days from params),
    'daily_cap', (select cap from params),
    'include_internal', coalesce(p_include_internal, false),
    'per_day', coalesce((select jsonb_agg(to_jsonb(pd) order by pd.day desc) from per_day pd), '[]'::jsonb),
    'totals', jsonb_build_object(
      'parent_messages', (select count(*) from window_messages m where m.role = 'parent'),
      'active_parents', (select count(distinct m.user_id) from window_messages m where m.role = 'parent'),
      'failed_replies', (select count(*) from window_messages m where m.role = 'parent' and m.response_status = 'failed'),
      'median_reply_seconds', (select round((percentile_cont(0.5) within group (order by r.seconds))::numeric, 1) from replies r),
      'p90_reply_seconds', (select round((percentile_cont(0.9) within group (order by r.seconds))::numeric, 1) from replies r)
    ),
    'near_cap_today', coalesce((
      select jsonb_agg(jsonb_build_object('email', iu.email, 'messages_today', q.request_count) order by q.request_count desc)
      from public.chat_daily_quotas q
      join included_users iu on iu.user_id = q.user_id
      where q.quota_date = current_date and q.request_count >= ceil((select cap from params) * 0.8)
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.admin_funnel() from public, anon, authenticated;
revoke all on function public.admin_waitlist(integer) from public, anon, authenticated;
revoke all on function public.admin_grant_waitlist_access(text, text) from public, anon, authenticated;
revoke all on function public.admin_family_lookup(text, text) from public, anon, authenticated;
revoke all on function public.admin_chat_usage(integer, integer, boolean) from public, anon, authenticated;

grant execute on function public.admin_funnel() to service_role;
grant execute on function public.admin_waitlist(integer) to service_role;
grant execute on function public.admin_grant_waitlist_access(text, text) to service_role;
grant execute on function public.admin_family_lookup(text, text) to service_role;
grant execute on function public.admin_chat_usage(integer, integer, boolean) to service_role;
