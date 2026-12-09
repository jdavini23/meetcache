-- Cache Family plan: one paid subscription per family (household). One parent pays and
-- both parents get Plus. Stripe is the source of truth; this row mirrors the
-- family's Stripe customer and its current subscription, and is written only by
-- the API (service role) from Stripe webhooks and the checkout return.

create table public.household_billing (
  household_id uuid primary key references public.households(id) on delete cascade,
  stripe_customer_id text not null unique check (stripe_customer_id ~ '^cus_[A-Za-z0-9]+$'),
  -- The parent whose card pays. Only they can open the Stripe billing portal.
  billing_user_id uuid references auth.users(id) on delete set null,
  stripe_subscription_id text unique check (stripe_subscription_id is null or stripe_subscription_id ~ '^sub_[A-Za-z0-9]+$'),
  -- Stripe subscription status: trialing, active, past_due, canceled, unpaid, incomplete, ...
  status text,
  billing_interval text check (billing_interval is null or billing_interval in ('month', 'year')),
  trial_ends_at timestamptz,
  current_period_ends_at timestamptz,
  cancel_at_period_end boolean not null default false,
  -- A family gets the free trial once.
  had_trial boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index household_billing_billing_user_id_idx on public.household_billing (billing_user_id);

alter table public.household_billing enable row level security;
revoke all on table public.household_billing from public, anon, authenticated;
grant select, insert, update, delete on table public.household_billing to service_role;
