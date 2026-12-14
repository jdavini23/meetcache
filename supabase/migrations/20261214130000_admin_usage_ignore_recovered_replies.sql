-- Reply time on /admin counted every reply, so one request recovered days later
-- (parent message Nov 30, reply Dec 7) pushed the 14-day p90 to 6 days.
-- Count only replies to messages inside the window that were saved within
-- 10 minutes (chat generation times out at 45s), so recovered requests drop out.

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
      -- A reply saved long after its message is a recovered request, not reply time.
      and p.created_at >= (current_date - ((select days from params) - 1))::timestamptz
      and a.created_at - p.created_at < interval '10 minutes'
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

