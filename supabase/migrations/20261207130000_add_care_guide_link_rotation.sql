-- A guide link is shown once and only its hash is stored, so a parent who loses
-- it gets a new one instead. The new link replaces the old, which stops working.
create or replace function public.rotate_care_guide_link(
  p_user_id uuid,
  p_guide_id uuid,
  p_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  guide public.care_guides%rowtype;
begin
  select g.* into guide
  from public.care_guides g
  join public.household_members m on m.household_id = g.household_id and m.user_id = p_user_id
  where g.id = p_guide_id
  for update of g;

  if guide.id is null then
    raise exception 'guide_not_found';
  end if;
  if guide.revoked_at is not null then
    raise exception 'guide_revoked';
  end if;
  if guide.expires_at is not null and guide.expires_at <= now() then
    raise exception 'guide_expired';
  end if;

  update public.care_guides set token_hash = p_token_hash where id = guide.id;
  return guide.id;
end;
$$;

revoke all on function public.rotate_care_guide_link(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.rotate_care_guide_link(uuid, uuid, text) to service_role;
