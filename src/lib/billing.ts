export type BillingInterval = 'month' | 'year';

export type BillingStatus = {
  enabled: boolean;
  plan?: 'free' | 'plus';
  status?: string | null;
  interval?: BillingInterval | null;
  trialEndsAt?: string | null;
  currentPeriodEndsAt?: string | null;
  cancelAtPeriodEnd?: boolean;
  paidByMe?: boolean;
  canManage?: boolean;
  trialAvailable?: boolean;
  freeDailyLimit?: number;
  messagesUsedToday?: number;
  trialDays?: number;
  prices?: Partial<Record<BillingInterval, { amount: number; currency: string }>>;
};

export function formatPrice(price: { amount: number; currency: string } | undefined) {
  if (!price) return '';
  const whole = price.amount % 100 === 0;
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: price.currency.toUpperCase(),
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(price.amount / 100);
}

// How much the yearly price saves over twelve monthly payments, as a whole percent.
export function yearlySavingsPercent(prices: BillingStatus['prices']) {
  const month = prices?.month?.amount;
  const year = prices?.year?.amount;
  if (!month || !year || year >= month * 12) return 0;
  return Math.round((1 - year / (month * 12)) * 100);
}

export function formatPlanDate(value: string | null | undefined) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

// A short line on the family's plan, shown under the plan heading.
export function planSummary(billing: BillingStatus) {
  if (billing.plan !== 'plus') {
    const limit = billing.freeDailyLimit ?? 0;
    const used = Math.min(billing.messagesUsedToday ?? 0, limit);
    return `Free plan: ${limit} messages a day for each parent. You’ve used ${used} today.`;
  }
  const who = billing.paidByMe ? 'You pay' : 'Your partner pays';
  if (billing.status === 'past_due') return `${who} for the Family plan, and the last payment didn’t go through. Update the card to keep it.`;
  if (billing.cancelAtPeriodEnd) return `The Family plan ends ${formatPlanDate(billing.currentPeriodEndsAt ?? billing.trialEndsAt)}. Both parents have unlimited chat until then.`;
  if (billing.status === 'trialing') return `Free trial until ${formatPlanDate(billing.trialEndsAt)}. Both parents have unlimited chat. ${who === 'You pay' ? 'You’re' : 'Your partner is'} billed after that.`;
  return `${who} for the Family plan${billing.interval ? `, billed ${billing.interval === 'year' ? 'yearly' : 'monthly'}` : ''}. Both parents have unlimited chat.`;
}
