-- Phase 1: shared family. Two parents share one household: the same child
-- profile and the same saved memories. Each parent keeps a private conversation.
--
-- Access model:
--   household_members: one household per user (user_id is the primary key).
--   child_profiles:    belong to a household; user_id now records who created it.
--   child_memories:    shared through the child profile; user_id records who added it.
--   conversations, messages, summaries, suggestions, memory uses: stay per user.
-- Writes beyond the profile and conversation go through the API (service role),
-- which calls the functions below.

create table public.households (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.household_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  role text not null check (role in ('owner', 'partner')),
  created_at timestamptz not null default now()
);

create index household_members_household_id_idx on public.household_members (household_id);

create table public.household_invites (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  invited_by uuid references auth.users(id) on delete set null,
  email text not null check (email = lower(trim(email)) and char_length(email) between 3 and 320),
  -- Only a SHA-256 hash of the token is stored; the token itself lives in the email.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create unique index household_invites_one_open_idx
  on public.household_invites (household_id)
  where accepted_at is null and revoked_at is null;
create index household_invites_email_idx on public.household_invites (email);

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

revoke all on table public.households, public.household_members, public.household_invites from public, anon, authenticated;
grant select, insert, update, delete on table public.households, public.household_members, public.household_invites to service_role;
-- Browsers only need to see their own membership row; the partner list comes from the API.
grant select on table public.household_members to authenticated;
create policy "users read own household membership" on public.household_members
  for select to authenticated using ((select auth.uid()) = user_id);

-- Give every existing child profile its own household, owned by its creator.
alter table public.child_profiles add column household_id uuid references public.households(id) on delete cascade;

do $$
declare
  profile record;
  new_household_id uuid;
begin
  for profile in select id, user_id from public.child_profiles where household_id is null loop
    insert into public.households default values returning id into new_household_id;
    insert into public.household_members (household_id, user_id, role) values (new_household_id, profile.user_id, 'owner');
    update public.child_profiles set household_id = new_household_id where id = profile.id;
  end loop;
end;
$$;

alter table public.child_profiles alter column household_id set not null;
alter table public.child_profiles add constraint child_profiles_household_id_key unique (household_id);

-- The creator's account can go away while the partner keeps the family.
alter table public.child_profiles drop constraint child_profiles_user_id_key;
alter table public.child_profiles alter column user_id drop not null;
alter table public.child_profiles drop constraint child_profiles_user_id_fkey;
alter table public.child_profiles add constraint child_profiles_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- A memory stays with the family when the parent who added it leaves, and when
-- the conversation it came from is deleted.
alter table public.child_memories alter column user_id drop not null;
alter table public.child_memories drop constraint child_memories_user_id_fkey;
alter table public.child_memories add constraint child_memories_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;
alter table public.child_memories alter column source_conversation_id drop not null;
alter table public.child_memories drop constraint child_memories_source_conversation_id_fkey;
alter table public.child_memories add constraint child_memories_source_conversation_id_fkey
  foreign key (source_conversation_id) references public.conversations(id) on delete set null;

-- One private conversation per parent per child.
alter table public.conversations drop constraint conversations_child_profile_id_key;
alter table public.conversations add constraint conversations_child_profile_id_user_id_key unique (child_profile_id, user_id);

-- New profiles join the creator's household, creating one on first onboarding.
-- The household is always derived from the creator, never taken from the client.
create or replace function private.assign_child_profile_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_household_id uuid;
begin
  if tg_op = 'UPDATE' then
    new.household_id := old.household_id;
    -- The creator can only be cleared (when they leave), never reassigned.
    if new.user_id is not null then
      new.user_id := old.user_id;
    end if;
    return new;
  end if;

  if new.user_id is null then
    raise exception 'A child profile needs a creator';
  end if;

  select household_id into member_household_id
  from public.household_members
  where user_id = new.user_id;

  if member_household_id is null then
    insert into public.households default values returning id into member_household_id;
    insert into public.household_members (household_id, user_id, role)
    values (member_household_id, new.user_id, 'owner');
  end if;

  new.household_id := member_household_id;
  return new;
end;
$$;

revoke all on function private.assign_child_profile_household() from public, anon, authenticated;

create trigger child_profiles_assign_household
  before insert or update on public.child_profiles
  for each row execute function private.assign_child_profile_household();

-- A household with no members left is deleted with everything in it.
create or replace function private.delete_empty_household()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.households household
  where household.id = old.household_id
    and not exists (select 1 from public.household_members member where member.household_id = old.household_id);
  return null;
end;
$$;

revoke all on function private.delete_empty_household() from public, anon, authenticated;

create trigger household_members_delete_empty_household
  after delete on public.household_members
  for each row execute function private.delete_empty_household();

-- Row-level security follows household membership.
drop policy "users manage own child profile" on public.child_profiles;
-- The creator clause lets onboarding's insert return the new row: the membership
-- the trigger adds is not yet visible to this policy in the same statement.
-- A creator who leaves the household has user_id cleared, so it grants nothing extra.
create policy "household members read child profile" on public.child_profiles
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or household_id in (select member.household_id from public.household_members member where member.user_id = (select auth.uid()))
  );
create policy "household members update child profile" on public.child_profiles
  for update to authenticated
  using (household_id in (select member.household_id from public.household_members member where member.user_id = (select auth.uid())))
  with check (household_id in (select member.household_id from public.household_members member where member.user_id = (select auth.uid())));
create policy "parents create child profile" on public.child_profiles
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "household members delete child profile" on public.child_profiles
  for delete to authenticated
  using (household_id in (select member.household_id from public.household_members member where member.user_id = (select auth.uid())));

drop policy "users manage own conversation" on public.conversations;
create policy "users manage own conversation" on public.conversations
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.child_profiles profile
      join public.household_members member on member.household_id = profile.household_id
      where profile.id = child_profile_id and member.user_id = (select auth.uid())
    )
  );

drop policy "users read own child memories" on public.child_memories;
create policy "household members read child memories" on public.child_memories
  for select to authenticated
  using (exists (
    select 1
    from public.child_profiles profile
    join public.household_members member on member.household_id = profile.household_id
    where profile.id = child_profile_id and member.user_id = (select auth.uid())
  ));

alter table public.product_events drop constraint product_events_event_name_check;
alter table public.product_events add constraint product_events_event_name_check check (event_name in (
  'app_session_started',
  'memory_manager_opened',
  'memory_use_disclosure_opened',
  'memory_updated',
  'memory_deleted',
  'partner_invite_sent',
  'partner_invite_accepted',
  'partner_removed'
));

-- Memories are shared: any household member can save, edit or remove them.
create or replace function public.resolve_memory_suggestion(
  p_suggestion_id uuid,
  p_user_id uuid,
  p_action text,
  p_content text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  suggestion public.memory_suggestions%rowtype;
  final_content text;
  new_memory public.child_memories%rowtype;
  final_action text;
  memory_count integer;
begin
  select * into suggestion
  from public.memory_suggestions
  where id = p_suggestion_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'Memory suggestion not found';
  end if;

  if suggestion.decision <> 'pending' then
    raise exception 'Memory suggestion has already been resolved';
  end if;

  if p_action = 'reject' then
    update public.memory_suggestions
    set decision = 'rejected', decided_at = now()
    where id = suggestion.id;
    return jsonb_build_object('id', suggestion.id, 'decision', 'rejected');
  end if;

  if p_action <> 'accept' then
    raise exception 'Unsupported memory suggestion action';
  end if;

  -- Locking the profile serializes both parents' saves against the shared limit.
  perform 1
  from public.child_profiles profile
  join public.household_members member on member.household_id = profile.household_id
  where profile.id = suggestion.child_profile_id and member.user_id = p_user_id
  for update of profile;

  if not found then
    raise exception 'Child profile not found';
  end if;

  select count(*) into memory_count
  from public.child_memories
  where child_profile_id = suggestion.child_profile_id;

  if memory_count >= 12 then
    raise exception 'memory_limit_reached';
  end if;

  final_content := trim(coalesce(p_content, suggestion.suggested_content));
  if char_length(final_content) < 1 or char_length(final_content) > 280 then
    raise exception 'Memory content must be between 1 and 280 characters';
  end if;

  final_action := case when p_content is null or final_content = suggestion.suggested_content then 'accepted' else 'edited' end;
  insert into public.child_memories (child_profile_id, user_id, memory_type, content, source_conversation_id, parent_action)
  values (suggestion.child_profile_id, p_user_id, suggestion.suggested_type, final_content, suggestion.conversation_id, final_action)
  returning * into new_memory;

  update public.memory_suggestions
  set decision = final_action, resulting_memory_id = new_memory.id, decided_at = now()
  where id = suggestion.id;

  return jsonb_build_object(
    'id', suggestion.id,
    'decision', final_action,
    'memory', jsonb_build_object(
      'id', new_memory.id,
      'child_profile_id', new_memory.child_profile_id,
      'memory_type', new_memory.memory_type,
      'content', new_memory.content,
      'parent_action', new_memory.parent_action,
      'added_by_me', true,
      'created_at', new_memory.created_at,
      'updated_at', new_memory.updated_at
    )
  );
end;
$$;

create or replace function public.update_child_memory(
  p_memory_id uuid,
  p_user_id uuid,
  p_content text
)
returns public.child_memories
language plpgsql
security invoker
set search_path = ''
as $$
declare
  memory public.child_memories%rowtype;
begin
  select stored.* into memory
  from public.child_memories stored
  join public.child_profiles profile on profile.id = stored.child_profile_id
  join public.household_members member on member.household_id = profile.household_id
  where stored.id = p_memory_id and member.user_id = p_user_id
  for update of stored;

  if not found then
    raise exception 'Memory not found';
  end if;

  if char_length(trim(p_content)) < 1 or char_length(trim(p_content)) > 280 then
    raise exception 'Memory content must be between 1 and 280 characters';
  end if;

  update public.child_memories
  set content = trim(p_content)
  where id = memory.id
  returning * into memory;

  insert into public.product_events (user_id, event_name, subject_id)
  values (p_user_id, 'memory_updated', memory.id);

  return memory;
end;
$$;

create or replace function public.delete_child_memory(
  p_memory_id uuid,
  p_user_id uuid
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  memory public.child_memories%rowtype;
begin
  select stored.* into memory
  from public.child_memories stored
  join public.child_profiles profile on profile.id = stored.child_profile_id
  join public.household_members member on member.household_id = profile.household_id
  where stored.id = p_memory_id and member.user_id = p_user_id
  for update of stored;

  if not found then
    raise exception 'Memory not found';
  end if;

  insert into public.product_events (user_id, event_name, subject_id)
  values (p_user_id, 'memory_deleted', memory.id);

  delete from public.child_memories where id = memory.id;
  return memory.id;
end;
$$;

-- Answers may cite any memory saved for the conversation's child, by either parent.
create or replace function public.persist_assistant_message_with_memory_uses(
  p_conversation_id uuid,
  p_user_id uuid,
  p_content text,
  p_in_reply_to uuid,
  p_memory_suggestion_eligible boolean,
  p_used_memory_ids uuid[] default '{}'::uuid[]
)
returns public.messages
language plpgsql
security invoker
set search_path = ''
as $$
declare
  new_message public.messages%rowtype;
  expected_memory_count integer;
  inserted_memory_count integer;
begin
  if p_content is null or char_length(trim(p_content)) not between 1 and 8000 then
    raise exception 'Assistant content must be between 1 and 8000 characters';
  end if;

  if not exists (
    select 1
    from public.conversations conversation
    join public.messages parent_message
      on parent_message.id = p_in_reply_to
      and parent_message.conversation_id = conversation.id
      and parent_message.user_id = p_user_id
      and parent_message.role = 'parent'
    where conversation.id = p_conversation_id
      and conversation.user_id = p_user_id
  ) then
    raise exception 'Conversation or parent message not found';
  end if;

  if cardinality(coalesce(p_used_memory_ids, '{}'::uuid[])) > 12 then
    raise exception 'At most 12 memory references are allowed';
  end if;

  select count(distinct memory_ids.memory_id)
  into expected_memory_count
  from unnest(coalesce(p_used_memory_ids, '{}'::uuid[])) as memory_ids(memory_id);

  if expected_memory_count <> cardinality(coalesce(p_used_memory_ids, '{}'::uuid[])) then
    raise exception 'Duplicate memory references are not allowed';
  end if;

  insert into public.messages (
    conversation_id,
    user_id,
    role,
    content,
    in_reply_to,
    memory_suggestion_eligible
  )
  values (
    p_conversation_id,
    p_user_id,
    'assistant',
    trim(p_content),
    p_in_reply_to,
    p_memory_suggestion_eligible
  )
  returning * into new_message;

  insert into public.memory_message_uses (
    assistant_message_id,
    child_memory_id,
    user_id,
    memory_type_snapshot,
    content_snapshot
  )
  select
    new_message.id,
    memory.id,
    p_user_id,
    memory.memory_type,
    memory.content
  from public.child_memories memory
  join public.conversations conversation
    on conversation.child_profile_id = memory.child_profile_id
  where memory.id = any(coalesce(p_used_memory_ids, '{}'::uuid[]))
    and conversation.id = p_conversation_id
    and conversation.user_id = p_user_id;

  get diagnostics inserted_memory_count = row_count;
  if inserted_memory_count <> expected_memory_count then
    raise exception 'One or more memory references are unavailable';
  end if;

  return new_message;
end;
$$;

-- Partner invites. The API generates the token, emails it and passes only its hash.
create or replace function public.create_household_invite(
  p_user_id uuid,
  p_email text,
  p_token_hash text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  member_household_id uuid;
  member_count integer;
  invite public.household_invites%rowtype;
begin
  select household_id into member_household_id
  from public.household_members
  where user_id = p_user_id
  for update;

  if member_household_id is null then
    raise exception 'household_not_found';
  end if;

  -- Lock the household so two invites or an invite and an accept cannot race.
  perform 1 from public.households where id = member_household_id for update;

  select count(*) into member_count from public.household_members where household_id = member_household_id;
  if member_count >= 2 then
    raise exception 'household_full';
  end if;

  -- Each invite sends an email, so cap how many a household can send.
  if (
    select count(*) from public.household_invites
    where household_id = member_household_id and created_at > now() - interval '1 day'
  ) >= 5 then
    raise exception 'invite_limit_reached';
  end if;

  update public.household_invites
  set revoked_at = now()
  where household_id = member_household_id and accepted_at is null and revoked_at is null;

  insert into public.household_invites (household_id, invited_by, email, token_hash)
  values (member_household_id, p_user_id, lower(trim(p_email)), p_token_hash)
  returning * into invite;

  insert into public.product_events (user_id, event_name, subject_id)
  values (p_user_id, 'partner_invite_sent', invite.id);

  return jsonb_build_object('id', invite.id, 'email', invite.email, 'expires_at', invite.expires_at);
end;
$$;

create or replace function public.accept_household_invite(
  p_user_id uuid,
  p_email text,
  p_token_hash text,
  p_replace_own_family boolean default false
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  invite public.household_invites%rowtype;
  current_household_id uuid;
  member_count integer;
begin
  select * into invite
  from public.household_invites
  where token_hash = p_token_hash
  for update;

  if not found or invite.revoked_at is not null then
    raise exception 'invite_not_found';
  end if;

  if invite.accepted_at is not null then
    if invite.accepted_by = p_user_id then
      return jsonb_build_object('household_id', invite.household_id, 'status', 'joined');
    end if;
    raise exception 'invite_not_found';
  end if;

  if invite.expires_at <= now() then
    raise exception 'invite_expired';
  end if;

  if invite.email <> lower(trim(p_email)) then
    raise exception 'invite_email_mismatch';
  end if;

  perform 1 from public.households where id = invite.household_id for update;

  select household_id into current_household_id
  from public.household_members
  where user_id = p_user_id
  for update;

  if current_household_id = invite.household_id then
    return jsonb_build_object('household_id', invite.household_id, 'status', 'joined');
  end if;

  select count(*) into member_count from public.household_members where household_id = invite.household_id;
  if member_count >= 2 then
    raise exception 'household_full';
  end if;

  if current_household_id is not null then
    if exists (
      select 1 from public.household_members
      where household_id = current_household_id and user_id <> p_user_id
    ) then
      raise exception 'already_in_family';
    end if;

    if exists (select 1 from public.child_profiles where household_id = current_household_id)
      and not p_replace_own_family then
      raise exception 'has_own_family';
    end if;

    -- Leaving a one-person household deletes it, with its profile and chat.
    delete from public.household_members where user_id = p_user_id;
  end if;

  insert into public.household_members (household_id, user_id, role)
  values (invite.household_id, p_user_id, 'partner');

  update public.household_invites
  set accepted_at = now(), accepted_by = p_user_id
  where id = invite.id;

  insert into public.product_events (user_id, event_name, subject_id)
  values (p_user_id, 'partner_invite_accepted', invite.id);

  return jsonb_build_object('household_id', invite.household_id, 'status', 'joined');
end;
$$;

create or replace function public.remove_household_member(
  p_user_id uuid,
  p_member_id uuid
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  member_household_id uuid;
begin
  if p_user_id = p_member_id then
    raise exception 'member_not_found';
  end if;

  select household_id into member_household_id
  from public.household_members
  where user_id = p_user_id;

  if member_household_id is null then
    raise exception 'member_not_found';
  end if;

  perform 1 from public.households where id = member_household_id for update;

  if not exists (
    select 1 from public.household_members
    where household_id = member_household_id and user_id = p_member_id
  ) then
    raise exception 'member_not_found';
  end if;

  -- The removed parent's private chat about this child goes with them.
  -- Memories they saved stay with the family.
  delete from public.conversations
  where user_id = p_member_id
    and child_profile_id in (select id from public.child_profiles where household_id = member_household_id);

  update public.child_profiles
  set user_id = null
  where household_id = member_household_id and user_id = p_member_id;

  delete from public.household_members where user_id = p_member_id;

  insert into public.product_events (user_id, event_name, subject_id)
  values (p_user_id, 'partner_removed', member_household_id);
end;
$$;

revoke all on function public.create_household_invite(uuid, text, text) from public, anon, authenticated;
revoke all on function public.accept_household_invite(uuid, text, text, boolean) from public, anon, authenticated;
revoke all on function public.remove_household_member(uuid, uuid) from public, anon, authenticated;
grant execute on function public.create_household_invite(uuid, text, text) to service_role;
grant execute on function public.accept_household_invite(uuid, text, text, boolean) to service_role;
grant execute on function public.remove_household_member(uuid, uuid) to service_role;

-- An invited partner may create an account while their invite is open,
-- without waiting for a waitlist approval.
create or replace function public.hook_require_waitlist_access(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  signup_email text := lower(trim(event->'user'->>'email'));
begin
  if signup_email is not null and (
    exists (
      select 1
      from public.waitlist
      where email = signup_email
        and access_granted_at is not null
    )
    or exists (
      select 1
      from public.household_invites
      where email = signup_email
        and accepted_at is null
        and revoked_at is null
        and expires_at > now()
    )
  ) then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object(
    'error', jsonb_build_object(
      'http_code', 403,
      'message', 'Cache is invite-only right now. Join the waitlist at meetcache.com and we''ll email you when your spot opens.'
    )
  );
end;
$$;

grant execute on function public.hook_require_waitlist_access(jsonb) to supabase_auth_admin;
revoke execute on function public.hook_require_waitlist_access(jsonb) from public, anon, authenticated;
