-- Landing page survey for the "parent together" positioning:
-- 1. a new use-case option, partner_same_page
-- 2. a follow-up question, "Would your partner use Cache with you?"

-- 1. Allow the new use-case value.
alter table public.waitlist_use_case_submissions
  drop constraint if exists waitlist_use_case_submissions_use_case_signal_check;
alter table public.waitlist_use_case_submissions
  add constraint waitlist_use_case_submissions_use_case_signal_check check (
    use_case_signal in (
      'partner_same_page',
      'sleep_bedtime',
      'behavior_emotions',
      'routines_transitions',
      'something_else'
    )
  );

alter policy "anon can submit waitlist use case"
  on public.waitlist_use_case_submissions
  to anon, authenticated
  with check (
    length(email) between 3 and 320
    and use_case_signal in (
      'partner_same_page',
      'sleep_bedtime',
      'behavior_emotions',
      'routines_transitions',
      'something_else'
    )
  );

-- 2. Partner follow-up, stored on the waitlist row the same way as the use case.
alter table public.waitlist
  add column if not exists partner_signal text;

create table if not exists public.waitlist_partner_submissions (
  id bigint generated always as identity primary key,
  email text not null,
  partner_signal text not null check (partner_signal in ('yes', 'maybe', 'no', 'solo')),
  submitted_at timestamp with time zone not null default now()
);

alter table public.waitlist_partner_submissions enable row level security;

revoke all on table public.waitlist_partner_submissions from anon, authenticated;
grant insert (email, partner_signal)
  on table public.waitlist_partner_submissions to anon, authenticated;

create policy "visitors can submit waitlist partner signal"
on public.waitlist_partner_submissions
for insert
to anon, authenticated
with check (
  length(email) between 3 and 320
  and partner_signal in ('yes', 'maybe', 'no', 'solo')
);

create or replace function private.apply_waitlist_partner_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.waitlist
  set partner_signal = new.partner_signal
  where email = lower(new.email);

  if not found then
    raise exception 'waitlist entry not found' using errcode = 'P0002';
  end if;

  return null;
end;
$$;

revoke all on function private.apply_waitlist_partner_signal() from public, anon, authenticated;

drop trigger if exists apply_waitlist_partner_signal_on_insert
  on public.waitlist_partner_submissions;

create trigger apply_waitlist_partner_signal_on_insert
before insert on public.waitlist_partner_submissions
for each row execute function private.apply_waitlist_partner_signal();
