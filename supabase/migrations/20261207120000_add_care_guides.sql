-- Phase 1b: the care guide. A parent picks what to share about their child and
-- sends a no-login link (/g/<token>) to a grandparent, sitter or teacher.
--
-- Access model:
--   care_guides, care_guide_items, guide_rate_limits: server-only (service role).
--   Parents manage guides through the API, which checks household membership in
--   the functions below. Recipients never get accounts: the API looks a guide up
--   by the SHA-256 hash of its token.

create table public.care_guides (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  child_profile_id uuid not null references public.child_profiles(id) on delete cascade,
  -- The parent who created it; guides belong to the family, so either parent manages them.
  user_id uuid references auth.users(id) on delete set null,
  recipient_label text not null check (char_length(recipient_label) between 1 and 80),
  -- How the recipient knows the parent, for "Shared by Sam". Optional.
  sender_name text check (sender_name is null or char_length(sender_name) between 1 and 60),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- Null means the link lasts until a parent turns it off.
  expires_at timestamptz,
  revoked_at timestamptz,
  -- Caregiver questions arrive in phase 2; the column exists so links stay stable.
  allow_questions boolean not null default false,
  -- Typed by the parent, never generated: emergency_contacts, allergies,
  -- medications, doctor, house_rules (strings).
  basics jsonb not null default '{}'::jsonb check (jsonb_typeof(basics) = 'object' and pg_column_size(basics) <= 8000),
  open_count integer not null default 0 check (open_count >= 0),
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index care_guides_household_id_idx on public.care_guides (household_id, created_at desc);
create index care_guides_child_profile_id_idx on public.care_guides (child_profile_id);

create table public.care_guide_items (
  id uuid primary key default gen_random_uuid(),
  guide_id uuid not null references public.care_guides(id) on delete cascade,
  -- Deleting a memory removes it from every guide that shared it.
  memory_id uuid references public.child_memories(id) on delete cascade,
  profile_field text check (profile_field in ('routines', 'challenges', 'parent_notes')),
  -- The heading the item appears under; memory types plus the profile's own sections.
  section text not null check (section in (
    'trigger', 'helps', 'worsens', 'parent_preference', 'recurring_situation',
    'routine', 'school_context', 'sensory_context', 'challenges', 'notes'
  )),
  -- The wording for this recipient; editing it never changes the memory.
  display_text text not null check (char_length(display_text) between 1 and 2000),
  position smallint not null check (position between 0 and 99),
  check ((memory_id is null) <> (profile_field is null))
);

create index care_guide_items_guide_id_idx on public.care_guide_items (guide_id, position);
create index care_guide_items_memory_id_idx on public.care_guide_items (memory_id) where memory_id is not null;

create table public.guide_rate_limits (
  -- 'token:<hash>' or 'ip:<hash>'; IPs are hashed by the API before they get here.
  key text primary key check (char_length(key) between 1 and 100),
  window_started_at timestamptz not null,
  request_count integer not null check (request_count > 0)
);

create trigger care_guides_set_updated_at before update on public.care_guides
  for each row when (old.open_count is not distinct from new.open_count)
  execute function public.set_updated_at();

alter table public.care_guides enable row level security;
alter table public.care_guide_items enable row level security;
alter table public.guide_rate_limits enable row level security;

revoke all on table public.care_guides, public.care_guide_items, public.guide_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on table public.care_guides, public.care_guide_items, public.guide_rate_limits to service_role;

alter table public.product_events drop constraint product_events_event_name_check;
alter table public.product_events add constraint product_events_event_name_check check (event_name in (
  'app_session_started',
  'memory_manager_opened',
  'memory_use_disclosure_opened',
  'memory_updated',
  'memory_deleted',
  'partner_invite_sent',
  'partner_invite_accepted',
  'partner_removed',
  'guide_shared',
  'guide_opened'
));

-- Checks a basics object and returns it with blank values removed.
create or replace function private.clean_guide_basics(p_basics jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  cleaned jsonb := '{}'::jsonb;
  entry record;
begin
  if p_basics is null then
    return '{}'::jsonb;
  end if;
  if jsonb_typeof(p_basics) <> 'object' then
    raise exception 'invalid_guide';
  end if;
  for entry in select key, value from jsonb_each(p_basics) loop
    if entry.key not in ('emergency_contacts', 'allergies', 'medications', 'doctor', 'house_rules')
      or jsonb_typeof(entry.value) <> 'string'
      or char_length(entry.value #>> '{}') > 1000 then
      raise exception 'invalid_guide';
    end if;
    if char_length(trim(entry.value #>> '{}')) > 0 then
      cleaned := cleaned || jsonb_build_object(entry.key, trim(entry.value #>> '{}'));
    end if;
  end loop;
  return cleaned;
end;
$$;

-- Replaces a guide's items. Each item is {memory_id} or {profile_field} plus
-- display_text; array order is the order the recipient reads them in.
create or replace function private.replace_care_guide_items(p_guide_id uuid, p_child_profile_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item jsonb;
  item_index integer := 0;
  item_memory public.child_memories%rowtype;
  item_field text;
  item_text text;
  item_section text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 60 then
    raise exception 'invalid_guide';
  end if;

  delete from public.care_guide_items where guide_id = p_guide_id;

  for item in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(item) <> 'object' or jsonb_typeof(item -> 'display_text') <> 'string' then
      raise exception 'invalid_guide';
    end if;
    item_text := trim(item ->> 'display_text');
    if char_length(item_text) not between 1 and 2000 then
      raise exception 'invalid_guide';
    end if;

    item_field := null;
    item_memory := null;
    if item ? 'memory_id' and not item ? 'profile_field' then
      begin
        select * into item_memory from public.child_memories
        where id = (item ->> 'memory_id')::uuid and child_profile_id = p_child_profile_id;
      exception when invalid_text_representation then
        raise exception 'invalid_guide';
      end;
      if item_memory.id is null then
        raise exception 'memory_not_found';
      end if;
      item_section := item_memory.memory_type;
    elsif item ? 'profile_field' and not item ? 'memory_id' then
      item_field := item ->> 'profile_field';
      item_section := case item_field
        when 'routines' then 'routine'
        when 'challenges' then 'challenges'
        when 'parent_notes' then 'notes'
      end;
      if item_section is null then
        raise exception 'invalid_guide';
      end if;
    else
      raise exception 'invalid_guide';
    end if;

    if exists (
      select 1 from public.care_guide_items existing
      where existing.guide_id = p_guide_id
        and (existing.memory_id = item_memory.id or existing.profile_field = item_field)
    ) then
      raise exception 'invalid_guide';
    end if;

    insert into public.care_guide_items (guide_id, memory_id, profile_field, section, display_text, position)
    values (p_guide_id, item_memory.id, item_field, item_section, item_text, item_index);
    item_index := item_index + 1;
  end loop;
end;
$$;

revoke all on function private.clean_guide_basics(jsonb) from public, anon, authenticated;
revoke all on function private.replace_care_guide_items(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function public.create_care_guide(
  p_user_id uuid,
  p_token_hash text,
  p_recipient_label text,
  p_sender_name text,
  p_expires_at timestamptz,
  p_basics jsonb,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_household_id uuid;
  profile_id uuid;
  guide_id uuid;
begin
  select household_id into member_household_id from public.household_members where user_id = p_user_id;
  if member_household_id is null then
    raise exception 'household_not_found';
  end if;

  select id into profile_id from public.child_profiles where household_id = member_household_id;
  if profile_id is null then
    raise exception 'household_not_found';
  end if;

  perform 1 from public.households where id = member_household_id for update;
  if (
    select count(*) from public.care_guides
    where household_id = member_household_id and created_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'guide_limit_reached';
  end if;

  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'invalid_guide';
  end if;

  insert into public.care_guides (household_id, child_profile_id, user_id, recipient_label, sender_name, token_hash, expires_at, basics)
  values (
    member_household_id,
    profile_id,
    p_user_id,
    trim(p_recipient_label),
    nullif(trim(coalesce(p_sender_name, '')), ''),
    p_token_hash,
    p_expires_at,
    private.clean_guide_basics(p_basics)
  )
  returning id into guide_id;

  perform private.replace_care_guide_items(guide_id, profile_id, coalesce(p_items, '[]'::jsonb));

  insert into public.product_events (user_id, event_name, subject_id)
  values (p_user_id, 'guide_shared', guide_id);

  return guide_id;
end;
$$;

-- Null arguments leave a field unchanged, except expiry, which changes only
-- when p_set_expiry is true (so a guide can be switched to "until I turn it off").
create or replace function public.update_care_guide(
  p_user_id uuid,
  p_guide_id uuid,
  p_recipient_label text default null,
  p_sender_name text default null,
  p_basics jsonb default null,
  p_items jsonb default null,
  p_set_expiry boolean default false,
  p_expires_at timestamptz default null,
  p_revoke boolean default false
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

  if p_revoke then
    update public.care_guides set revoked_at = coalesce(revoked_at, now()) where id = guide.id;
    return guide.id;
  end if;

  if guide.revoked_at is not null then
    raise exception 'guide_revoked';
  end if;
  if p_set_expiry and p_expires_at is not null and p_expires_at <= now() then
    raise exception 'invalid_guide';
  end if;

  update public.care_guides
  set recipient_label = coalesce(trim(p_recipient_label), recipient_label),
      sender_name = case when p_sender_name is null then sender_name else nullif(trim(p_sender_name), '') end,
      basics = case when p_basics is null then basics else private.clean_guide_basics(p_basics) end,
      expires_at = case when p_set_expiry then p_expires_at else expires_at end
  where id = guide.id;

  if p_items is not null then
    perform private.replace_care_guide_items(guide.id, guide.child_profile_id, p_items);
  end if;

  return guide.id;
end;
$$;

-- Looks a guide up by its token hash for the recipient. Logs the open and
-- returns null when the link is unknown, turned off or expired.
create or replace function public.open_care_guide(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  guide public.care_guides%rowtype;
  profile public.child_profiles%rowtype;
  items jsonb;
begin
  -- Opens are not edits, so updated_at is left alone.
  update public.care_guides
  set open_count = open_count + 1, last_opened_at = now()
  where token_hash = p_token_hash
    and revoked_at is null
    and (expires_at is null or expires_at > now())
  returning * into guide;

  if guide.id is null then
    return null;
  end if;

  select * into profile from public.child_profiles where id = guide.child_profile_id;

  select coalesce(jsonb_agg(jsonb_build_object('section', i.section, 'text', i.display_text) order by i.position), '[]'::jsonb)
  into items
  from public.care_guide_items i
  where i.guide_id = guide.id;

  if guide.user_id is not null then
    insert into public.product_events (user_id, event_name, subject_id)
    values (guide.user_id, 'guide_opened', guide.id);
  end if;

  return jsonb_build_object(
    'recipient_label', guide.recipient_label,
    'sender_name', guide.sender_name,
    'nickname', profile.nickname,
    'birth_month', profile.birth_month,
    'birth_year', profile.birth_year,
    'pronouns', profile.pronouns,
    'basics', guide.basics,
    'items', items
  );
end;
$$;

create or replace function public.consume_guide_rate_limit(
  p_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_count integer;
begin
  if p_key is null or p_max_requests < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit request';
  end if;

  insert into public.guide_rate_limits (key, window_started_at, request_count)
  values (p_key, now(), 1)
  on conflict (key) do update
    set window_started_at = case
          when public.guide_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
          else public.guide_rate_limits.window_started_at
        end,
        request_count = case
          when public.guide_rate_limits.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
          else public.guide_rate_limits.request_count + 1
        end
  returning request_count into current_count;

  -- Old windows are useless; clear a few so the table stays small.
  delete from public.guide_rate_limits
  where key in (
    select key from public.guide_rate_limits
    where window_started_at < now() - interval '1 day'
    limit 20
  );

  return current_count <= p_max_requests;
end;
$$;

revoke all on function public.create_care_guide(uuid, text, text, text, timestamptz, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_care_guide(uuid, uuid, text, text, jsonb, jsonb, boolean, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.open_care_guide(text) from public, anon, authenticated;
revoke all on function public.consume_guide_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.create_care_guide(uuid, text, text, text, timestamptz, jsonb, jsonb) to service_role;
grant execute on function public.update_care_guide(uuid, uuid, text, text, jsonb, jsonb, boolean, timestamptz, boolean) to service_role;
grant execute on function public.open_care_guide(text) to service_role;
grant execute on function public.consume_guide_rate_limit(text, integer, integer) to service_role;
