-- Paid ads tag each ad with utm_content so a waitlist signup can be traced to
-- the creative that brought it. Apply before the matching client deploy: the
-- new client sends utm_content whenever the landing URL carries it.
alter table public.waitlist
  add column if not exists utm_content text;

alter table public.waitlist
  add constraint waitlist_utm_content_length check (coalesce(length(utm_content), 0) <= 100);

grant insert (utm_content) on table public.waitlist to anon, authenticated;
