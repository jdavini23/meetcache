import * as Sentry from '@sentry/node';
import Stripe from 'stripe';
import { uuidPattern } from './http.js';
import { positiveInteger } from './config.js';

// The Family plan is one subscription per family: one parent pays, both parents get it.
// Prices are found in Stripe by these lookup keys (see scripts/stripe-setup.mjs),
// so changing a price needs no deploy.
export const PLAN_LOOKUP_KEYS = { month: 'cache_family_monthly', year: 'cache_family_yearly' } as const;
export type BillingInterval = keyof typeof PLAN_LOOKUP_KEYS;

// A family keeps Plus while Stripe retries a failed payment (past_due).
const ENTITLED_STATUSES = new Set(['trialing', 'active', 'past_due']);

export type BillingConfig = {
  stripe: Stripe;
  webhookSecret: string;
  // Messages a day each parent on the free plan can send to Cache.
  freeDailyLimit: number;
  trialDays: number;
};

export type HouseholdBillingRow = {
  household_id: string;
  stripe_customer_id: string;
  billing_user_id: string | null;
  stripe_subscription_id: string | null;
  status: string | null;
  billing_interval: BillingInterval | null;
  trial_ends_at: string | null;
  current_period_ends_at: string | null;
  cancel_at_period_end: boolean;
  had_trial: boolean;
};

// Billing turns on only when Stripe is configured. Without it every family keeps
// today's behavior (no free cap), so the app never shows a paywall it can't sell.
// Live keys are refused unless STRIPE_ALLOW_LIVE=true, so nobody is charged by accident.
export function billingFromEnv(env: NodeJS.ProcessEnv = process.env): BillingConfig | undefined {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secretKey || !webhookSecret) return undefined;
  const isLive = /^(sk|rk)_live_/.test(secretKey);
  if (isLive && env.STRIPE_ALLOW_LIVE !== 'true') {
    console.warn(JSON.stringify({ event: 'billing_disabled', reason: 'live_key_not_allowed' }));
    return undefined;
  }
  return {
    stripe: new Stripe(secretKey, { maxNetworkRetries: 2, timeout: 15000 }),
    webhookSecret,
    freeDailyLimit: positiveInteger(env.CHAT_FREE_DAILY_LIMIT, 10),
    trialDays: positiveInteger(env.BILLING_TRIAL_DAYS, 7),
  };
}

export function isEntitled(row: Pick<HouseholdBillingRow, 'status'> | null | undefined) {
  return !!row?.status && ENTITLED_STATUSES.has(row.status);
}

export async function findHouseholdBilling(supabase: any, householdId: string): Promise<HouseholdBillingRow | null> {
  const { data, error } = await supabase.from('household_billing').select().eq('household_id', householdId).maybeSingle();
  if (error) throw error;
  return data ?? null;
}

const toIso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);

// Picks the subscription that decides the family's plan: a live one first, else the newest.
export function pickSubscription(subscriptions: Stripe.Subscription[]) {
  const sorted = [...subscriptions].sort((a, b) => b.created - a.created);
  return sorted.find((subscription) => ENTITLED_STATUSES.has(subscription.status)) ?? sorted[0] ?? null;
}

export function billingFieldsFromSubscription(subscription: Stripe.Subscription | null) {
  if (!subscription) {
    return { stripe_subscription_id: null, status: null, billing_interval: null, trial_ends_at: null, current_period_ends_at: null, cancel_at_period_end: false };
  }
  const item = subscription.items?.data?.[0];
  const interval = item?.price?.recurring?.interval;
  return {
    stripe_subscription_id: subscription.id,
    status: subscription.status,
    billing_interval: interval === 'month' || interval === 'year' ? interval : null,
    trial_ends_at: toIso(subscription.trial_end),
    current_period_ends_at: toIso(item?.current_period_end),
    // cancel_at covers cancellations scheduled for a date as well as period end.
    cancel_at_period_end: subscription.cancel_at_period_end || !!subscription.cancel_at,
  };
}

// Re-reads the customer's subscriptions from Stripe and mirrors the current one.
// Webhooks and the checkout return both call this, so event order never matters.
// A family has one plan: if two checkouts both completed, the newer duplicate is
// cancelled here. The payer is the parent who completed the kept subscription's
// checkout (its metadata.user_id), never whoever opened checkout last.
export async function syncCustomerBilling(supabase: any, stripe: Stripe, customerId: string) {
  const { data: subscriptions } = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
  const live = subscriptions.filter((subscription) => ENTITLED_STATUSES.has(subscription.status))
    .sort((a, b) => a.created - b.created);
  for (const duplicate of live.slice(1)) {
    await stripe.subscriptions.cancel(duplicate.id);
    // A duplicate past its trial may already have charged; flag it for a refund.
    Sentry.captureMessage('billing_duplicate_subscription_cancelled', { level: 'warning', tags: { event: 'billing_duplicate_subscription_cancelled' }, extra: { subscriptionId: duplicate.id, status: duplicate.status } });
  }
  const current = live[0] ?? pickSubscription(subscriptions);
  const fields = billingFieldsFromSubscription(current);
  const hadTrial = subscriptions.some((subscription) => !!subscription.trial_start);
  const update: Record<string, unknown> = { ...fields, updated_at: new Date().toISOString() };
  // Never clear had_trial once set.
  if (hadTrial) update.had_trial = true;
  const payerId = current?.metadata?.user_id;
  if (payerId && uuidPattern.test(payerId)) update.billing_user_id = payerId;
  const { data, error } = await supabase.from('household_billing').update(update)
    .eq('stripe_customer_id', customerId).select().maybeSingle();
  if (error) throw error;
  // Receipts go to the parent who pays.
  if (data && update.billing_user_id) {
    const payer = await supabase.auth.admin.getUserById(payerId).catch(() => null);
    const email: string | undefined = payer?.data?.user?.email;
    if (email) {
      const customer = await stripe.customers.retrieve(customerId);
      if (!('deleted' in customer && customer.deleted) && (customer as Stripe.Customer).email !== email) await stripe.customers.update(customerId, { email });
    }
  }
  return data as HouseholdBillingRow | null;
}

type PlusPrice = { id: string; amount: number; currency: string; interval: BillingInterval };
let priceCache: { at: number; prices: Partial<Record<BillingInterval, PlusPrice>> } | null = null;

export async function findPlusPrices(stripe: Stripe, now = Date.now()) {
  if (priceCache && now - priceCache.at < 10 * 60 * 1000) return priceCache.prices;
  const { data } = await stripe.prices.list({ lookup_keys: Object.values(PLAN_LOOKUP_KEYS), active: true, limit: 10 });
  const prices: Partial<Record<BillingInterval, PlusPrice>> = {};
  for (const [interval, lookupKey] of Object.entries(PLAN_LOOKUP_KEYS) as [BillingInterval, string][]) {
    const price = data.find((candidate) => candidate.lookup_key === lookupKey);
    if (price?.unit_amount != null) prices[interval] = { id: price.id, amount: price.unit_amount, currency: price.currency, interval };
  }
  priceCache = { at: now, prices };
  return prices;
}

export function resetPriceCacheForTests() {
  priceCache = null;
}

const LIVE_STATUSES = new Set(['trialing', 'active', 'past_due', 'unpaid', 'incomplete', 'paused']);

// Cancels every subscription of a Stripe customer that could still charge or renew.
export async function cancelCustomerSubscriptions(stripe: Stripe, customerId: string) {
  const { data } = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
  for (const subscription of data) {
    if (LIVE_STATUSES.has(subscription.status)) await stripe.subscriptions.cancel(subscription.id);
  }
}

// Cancels the subscriptions a deleted parent pays for, so their card stops being charged.
export async function cancelBillingPaidBy(supabase: any, stripe: Stripe, userId: string) {
  const { data, error } = await supabase.from('household_billing').select('stripe_customer_id').eq('billing_user_id', userId);
  if (error) throw error;
  for (const row of (data ?? []) as Pick<HouseholdBillingRow, 'stripe_customer_id'>[]) {
    await cancelCustomerSubscriptions(stripe, row.stripe_customer_id);
  }
}

// When the paying parent leaves a family that keeps going, Plus runs to the end
// of the paid period and then stops, so their card isn't charged for a family
// they left. The remaining parent can start their own subscription.
export async function stopRenewalIfPayerLeft(supabase: any, stripe: Stripe, householdId: string, leavingUserId: string) {
  const row = await findHouseholdBilling(supabase, householdId);
  if (!row?.stripe_subscription_id || row.billing_user_id !== leavingUserId || !isEntitled(row)) return;
  await stripe.subscriptions.update(row.stripe_subscription_id, { cancel_at_period_end: true });
  await syncCustomerBilling(supabase, stripe, row.stripe_customer_id);
}
