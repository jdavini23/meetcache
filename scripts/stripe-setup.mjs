// Sets up the Cache Family plan in Stripe: the product, a monthly and a yearly price found by
// lookup key, a customer portal configuration, and (with --webhook-url) the webhook
// endpoint. Safe to run again: it reuses what already exists.
//
//   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-setup.mjs \
//     [--webhook-url https://<deployment>/api/webhooks/stripe] [--monthly 599] [--yearly 4900]
//
// Refuses live keys unless --live is passed.
import Stripe from 'stripe';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : fallback;
};
const key = process.env.STRIPE_SECRET_KEY ?? '';
if (!/^(sk|rk)_(test|live)_/.test(key)) {
  console.error('Set STRIPE_SECRET_KEY to a Stripe secret key (sk_test_...).');
  process.exit(1);
}
if (/^(sk|rk)_live_/.test(key) && !args.includes('--live')) {
  console.error('That is a live key. Use a test key, or pass --live once you mean to sell for real.');
  process.exit(1);
}

const stripe = new Stripe(key);
const PRODUCT_ID = 'cache_family';
const monthly = Number(option('monthly', '599'));
const yearly = Number(option('yearly', '4900'));

let product;
try {
  product = await stripe.products.retrieve(PRODUCT_ID);
  console.log(`Product ${PRODUCT_ID} exists.`);
} catch {
  product = await stripe.products.create({
    id: PRODUCT_ID,
    name: 'Cache Family plan',
    description: 'Unlimited questions to Cache for both parents in your family.',
  });
  console.log(`Created product ${PRODUCT_ID}.`);
}

async function ensurePrice(lookupKey, amount, interval) {
  const { data } = await stripe.prices.list({ lookup_keys: [lookupKey], active: true, limit: 1 });
  const existing = data[0];
  if (existing && existing.unit_amount === amount && existing.recurring?.interval === interval) {
    console.log(`Price ${lookupKey} exists: ${existing.id}.`);
    return existing;
  }
  // transfer_lookup_key moves the key to the new price, so checkout picks it up.
  const price = await stripe.prices.create({
    product: product.id,
    currency: 'usd',
    unit_amount: amount,
    recurring: { interval },
    lookup_key: lookupKey,
    transfer_lookup_key: true,
    nickname: `Cache Family ${interval === 'month' ? 'monthly' : 'yearly'}`,
  });
  console.log(`Created price ${lookupKey}: ${price.id} (${amount} cents a ${interval}).`);
  return price;
}

const monthlyPrice = await ensurePrice('cache_family_monthly', monthly, 'month');
const yearlyPrice = await ensurePrice('cache_family_yearly', yearly, 'year');

// The portal lets the paying parent update their card, switch monthly/yearly, see invoices and cancel.
const portalFeatures = {
  payment_method_update: { enabled: true },
  invoice_history: { enabled: true },
  customer_update: { enabled: true, allowed_updates: ['email'] },
  subscription_cancel: { enabled: true, mode: 'at_period_end' },
  subscription_update: {
    enabled: true,
    default_allowed_updates: ['price'],
    proration_behavior: 'create_prorations',
    products: [{ product: product.id, prices: [monthlyPrice.id, yearlyPrice.id] }],
  },
};
const { data: configurations } = await stripe.billingPortal.configurations.list({ is_default: true, limit: 1 });
if (configurations[0]) {
  await stripe.billingPortal.configurations.update(configurations[0].id, { features: portalFeatures });
  console.log(`Updated the default customer portal configuration ${configurations[0].id}.`);
} else {
  const created = await stripe.billingPortal.configurations.create({ features: portalFeatures });
  console.log(`Created customer portal configuration ${created.id}. If the portal says it isn't set up, save the portal settings once in the Stripe dashboard.`);
}

const webhookUrl = option('webhook-url');
if (webhookUrl) {
  const events = [
    'checkout.session.completed',
    'customer.subscription.created',
    'customer.subscription.updated',
    'customer.subscription.deleted',
    'customer.subscription.paused',
    'customer.subscription.resumed',
  ];
  const { data: endpoints } = await stripe.webhookEndpoints.list({ limit: 100 });
  const existing = endpoints.find((endpoint) => endpoint.url === webhookUrl);
  if (existing) {
    await stripe.webhookEndpoints.update(existing.id, { enabled_events: events });
    console.log(`Webhook ${webhookUrl} exists (${existing.id}). Its signing secret is in the Stripe dashboard.`);
  } else {
    const endpoint = await stripe.webhookEndpoints.create({ url: webhookUrl, enabled_events: events, description: 'Cache Family plan billing' });
    console.log(`Created webhook ${endpoint.id}. Set STRIPE_WEBHOOK_SECRET to: ${endpoint.secret}`);
  }
}
