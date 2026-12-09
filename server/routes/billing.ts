import type express from 'express';
import * as Sentry from '@sentry/node';
import type Stripe from 'stripe';
import {
  findHouseholdBilling,
  findPlusPrices,
  isEntitled,
  syncCustomerBilling,
  type BillingConfig,
  type BillingInterval,
  type HouseholdBillingRow,
} from '../billing.js';
import { findHouseholdId } from '../household.js';
import { getAuthenticatedUser, logEvent, sendError } from '../http.js';
import type { AppContext } from '../types.js';

const DEFAULT_APP_URL = 'https://www.meetcache.com';

// Checkout returns the parent to the site they started from: production, a Vercel
// preview of this project, or local development. Anything else goes to APP_URL.
export function billingReturnBase(origin: string | undefined, appUrl: string | undefined) {
  const fallback = (appUrl ?? DEFAULT_APP_URL).replace(/\/$/, '');
  if (!origin) return fallback;
  try {
    const url = new URL(origin);
    const allowed = url.origin === new URL(fallback).origin
      || (url.protocol === 'https:' && /^meetcache-[a-z0-9-]+-funprojects\.vercel\.app$/.test(url.hostname))
      || (url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'));
    return allowed ? url.origin : fallback;
  } catch {
    return fallback;
  }
}

function serializeBilling(row: HouseholdBillingRow | null, userId: string) {
  const entitled = isEntitled(row);
  return {
    plan: entitled ? 'plus' as const : 'free' as const,
    status: row?.status ?? null,
    interval: entitled ? row?.billing_interval ?? null : null,
    trialEndsAt: row?.status === 'trialing' ? row.trial_ends_at : null,
    currentPeriodEndsAt: entitled ? row?.current_period_ends_at ?? null : null,
    cancelAtPeriodEnd: entitled ? !!row?.cancel_at_period_end : false,
    paidByMe: !!row && row.billing_user_id === userId,
    canManage: !!row && row.billing_user_id === userId && !!row.stripe_subscription_id,
    trialAvailable: !row?.had_trial,
  };
}

async function todaysMessageCount(supabase: any, userId: string) {
  const { data, error } = await supabase.from('chat_daily_quotas').select('quota_date, request_count').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const today = new Date().toISOString().slice(0, 10);
  return data?.quota_date === today ? data.request_count as number : 0;
}

export function registerBillingRoutes(app: express.Express, { supabase, billing, waitlistAlert }: AppContext) {
  // Without Stripe configured the app reports billing as off and never shows a paywall.
  app.get('/api/billing', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    if (!billing) return response.status(200).json({ enabled: false });
    const userId = authenticated.user.id;

    try {
      const householdId = await findHouseholdId(supabase, userId);
      const [row, used, prices] = await Promise.all([
        householdId ? findHouseholdBilling(supabase, householdId) : Promise.resolve(null),
        todaysMessageCount(supabase, userId),
        findPlusPrices(billing.stripe),
      ]);
      return response.status(200).json({
        enabled: true,
        ...serializeBilling(row, userId),
        freeDailyLimit: billing.freeDailyLimit,
        messagesUsedToday: used,
        trialDays: billing.trialDays,
        prices: Object.fromEntries(Object.entries(prices).map(([interval, price]) => [interval, { amount: price!.amount, currency: price!.currency }])),
      });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'billing_load_failed' } });
      logEvent('billing_load_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache could not load your plan right now.');
    }
  });

  app.post('/api/billing/checkout', async (request, response) => {
    const interval = request.body?.interval as BillingInterval;
    if (interval !== 'month' && interval !== 'year') return sendError(response, 400, 'Choose monthly or yearly.');
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    if (!billing) return sendError(response, 503, 'The Family plan isn’t available yet.', 'billing_disabled');
    const { stripe, trialDays } = billing;
    const user = authenticated.user;

    try {
      const householdId = await findHouseholdId(supabase, user.id);
      if (!householdId) return sendError(response, 409, 'Set up your child’s profile before upgrading.', 'household_not_found');
      let row = await findHouseholdBilling(supabase, householdId);
      if (isEntitled(row)) return sendError(response, 409, 'Your family already has the Family plan.', 'already_subscribed');

      const prices = await findPlusPrices(stripe);
      const price = prices[interval];
      if (!price) throw new Error(`Stripe price ${interval} is not set up.`);

      // One Stripe customer per family. The idempotency key keeps two partners who
      // click at once from creating two customers.
      if (!row) {
        const customer = await stripe.customers.create({
          email: user.email ?? undefined,
          metadata: { household_id: householdId, user_id: user.id },
        }, { idempotencyKey: `cache-household-customer-${householdId}` });
        const { error: insertError } = await supabase.from('household_billing')
          .upsert({ household_id: householdId, stripe_customer_id: customer.id, billing_user_id: user.id }, { onConflict: 'household_id', ignoreDuplicates: true });
        if (insertError) throw insertError;
        row = await findHouseholdBilling(supabase, householdId);
        if (!row) throw new Error('The billing row was not saved.');
      }
      // Whoever checks out pays, so receipts go to them.
      if (row.billing_user_id !== user.id) {
        if (user.email) await stripe.customers.update(row.stripe_customer_id, { email: user.email, metadata: { user_id: user.id } });
        const { error: payerError } = await supabase.from('household_billing')
          .update({ billing_user_id: user.id, updated_at: new Date().toISOString() }).eq('household_id', householdId);
        if (payerError) throw payerError;
      }

      const base = billingReturnBase(request.header('origin'), waitlistAlert.appUrl);
      const subscriptionData: Stripe.Checkout.SessionCreateParams.SubscriptionData = {
        metadata: { household_id: householdId, user_id: user.id },
      };
      if (!row.had_trial) {
        subscriptionData.trial_period_days = trialDays;
        // A trial that ends without a card cancels instead of failing to charge.
        subscriptionData.trial_settings = { end_behavior: { missing_payment_method: 'cancel' } };
      }
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: row.stripe_customer_id,
        client_reference_id: householdId,
        line_items: [{ price: price.id, quantity: 1 }],
        subscription_data: subscriptionData,
        payment_method_collection: 'always',
        allow_promotion_codes: true,
        metadata: { household_id: householdId, user_id: user.id },
        success_url: `${base}/app?billing=success`,
        cancel_url: `${base}/app?billing=cancelled`,
      });
      logEvent('billing_checkout_started', response.locals.requestId, { interval, trial: !row.had_trial });
      return response.status(200).json({ url: session.url });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'billing_checkout_failed' } });
      logEvent('billing_checkout_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache couldn’t open checkout. Please try again.');
    }
  });

  // Only the paying parent manages the card, plan and cancellation.
  app.post('/api/billing/portal', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    if (!billing) return sendError(response, 503, 'The Family plan isn’t available yet.', 'billing_disabled');
    const userId = authenticated.user.id;

    try {
      const householdId = await findHouseholdId(supabase, userId);
      const row = householdId ? await findHouseholdBilling(supabase, householdId) : null;
      if (!row?.stripe_subscription_id) return sendError(response, 404, 'Your family doesn’t have a subscription to manage.', 'no_subscription');
      if (row.billing_user_id !== userId) return sendError(response, 403, 'Your partner pays for the Family plan, so they manage it.', 'not_payer');
      const base = billingReturnBase(request.header('origin'), waitlistAlert.appUrl);
      const session = await billing.stripe.billingPortal.sessions.create({ customer: row.stripe_customer_id, return_url: `${base}/app?billing=portal` });
      return response.status(200).json({ url: session.url });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'billing_portal_failed' } });
      logEvent('billing_portal_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache couldn’t open billing. Please try again.');
    }
  });

  // Called when the parent comes back from Stripe, so Plus shows up even before
  // (or without) the webhook arriving.
  app.post('/api/billing/sync', async (request, response) => {
    const authenticated = await getAuthenticatedUser(request, response, supabase);
    if (!authenticated) return;
    if (!billing) return response.status(200).json({ enabled: false });
    const userId = authenticated.user.id;

    try {
      const householdId = await findHouseholdId(supabase, userId);
      const existing = householdId ? await findHouseholdBilling(supabase, householdId) : null;
      const row = existing ? await syncCustomerBilling(supabase, billing.stripe, existing.stripe_customer_id) : null;
      return response.status(200).json({ enabled: true, ...serializeBilling(row, userId) });
    } catch (error) {
      Sentry.captureException(error, { tags: { event: 'billing_sync_failed' } });
      logEvent('billing_sync_failed', response.locals.requestId);
      return sendError(response, 500, 'Cache couldn’t refresh your plan. Please try again.');
    }
  });

  app.post('/api/webhooks/stripe', async (request, response) => {
    if (!billing) return sendError(response, 503, 'Billing is not configured.');
    const signature = request.header('stripe-signature');
    const rawBody = Buffer.isBuffer(request.body) ? request.body : typeof request.body === 'string' ? request.body : null;
    if (!signature || !rawBody) return sendError(response, 400, 'A signed Stripe event is required.');

    let event: Stripe.Event;
    try {
      event = billing.stripe.webhooks.constructEvent(rawBody, signature, billing.webhookSecret);
    } catch {
      logEvent('stripe_webhook_rejected', response.locals.requestId);
      return sendError(response, 400, 'Invalid Stripe signature.');
    }

    const handled = ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed'];
    if (!handled.includes(event.type)) return response.status(200).json({ received: true });

    const object = event.data.object as { customer?: string | { id: string } | null };
    const customerId = typeof object.customer === 'string' ? object.customer : object.customer?.id;
    if (!customerId) return response.status(200).json({ received: true });

    try {
      const row = await syncCustomerBilling(supabase, billing.stripe, customerId);
      logEvent('stripe_webhook_synced', response.locals.requestId, { type: event.type, known: !!row, status: row?.status ?? 'none' });
      return response.status(200).json({ received: true });
    } catch (error) {
      // A 500 makes Stripe retry the event later.
      Sentry.captureException(error, { tags: { event: 'stripe_webhook_failed' } });
      logEvent('stripe_webhook_failed', response.locals.requestId, { type: event.type });
      return sendError(response, 500, 'Could not process the Stripe event.');
    }
  });
}
