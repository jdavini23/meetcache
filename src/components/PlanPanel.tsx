import { useCallback, useEffect, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import { formatPrice, planSummary, yearlySavingsPercent, type BillingInterval, type BillingStatus } from '../lib/billing';

export interface PlanPanelProps {
  accessToken: string;
  // The parent just came back from Stripe Checkout, so refresh the plan from Stripe first.
  returnedFromCheckout?: boolean;
}

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === 'string' ? body.error : fallback;
}

// The Family plan: one subscription for the family. Shows the plan, starts checkout,
// and opens Stripe's billing portal for the parent who pays.
export default function PlanPanel({ accessToken, returnedFromCheckout = false }: PlanPanelProps) {
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<BillingInterval | 'portal' | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (returnedFromCheckout) {
        await fetch('/api/billing/sync', { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } }).catch(() => undefined);
      }
      const response = await fetch('/api/billing', { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error(await readError(response, 'Cache could not load your plan right now.'));
      setBilling(await response.json() as BillingStatus);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Cache could not load your plan right now.');
    } finally {
      setLoading(false);
    }
  }, [accessToken, returnedFromCheckout]);

  useEffect(() => { void load(); }, [load]);

  const redirectTo = async (path: string, body: unknown, action: BillingInterval | 'portal') => {
    setBusy(action);
    setError('');
    try {
      const response = await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(await readError(response, 'Cache couldn’t open billing. Please try again.'));
      const { url } = await response.json() as { url?: string };
      if (!url) throw new Error('Cache couldn’t open billing. Please try again.');
      window.location.assign(url);
    } catch (redirectError) {
      setError(redirectError instanceof Error ? redirectError.message : 'Cache couldn’t open billing. Please try again.');
      setBusy(null);
    }
  };

  if (!loading && !error && !billing?.enabled) return null;

  const isPlus = billing?.plan === 'plus';
  const savings = yearlySavingsPercent(billing?.prices);
  const trial = billing?.trialAvailable && billing.trialDays ? `Start ${billing.trialDays}-day free trial` : 'Upgrade';

  return <section className="mb-8 rounded-2xl border border-sage/25 bg-mist/60 p-5" aria-labelledby="plan-title">
    <p className="app-eyebrow">Your family’s plan</p>
    <h2 id="plan-title" className="mt-2 flex items-center gap-2 font-serif text-2xl"><Sparkles className="size-5 text-clay" aria-hidden="true" />{isPlus ? 'Family plan' : 'Free plan'}</h2>
    {loading && <p className="mt-3 flex items-center gap-2 text-sm text-ink/60" role="status"><Loader2 className="size-4 animate-spin" />Loading your plan…</p>}
    {!loading && billing?.enabled && <p className="mt-3 text-sm leading-relaxed text-ink/75">{planSummary(billing)}</p>}
    {!loading && billing?.enabled && !isPlus && <>
      <p className="mt-3 text-sm leading-relaxed text-ink/75">The Family plan gives both parents unlimited questions to Cache. One subscription covers your whole family.</p>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {billing.prices?.month && <button type="button" disabled={busy !== null} onClick={() => void redirectTo('/api/billing/checkout', { interval: 'month' }, 'month')} className="app-button">
          {busy === 'month' && <Loader2 className="size-4 animate-spin" />}{trial} · {formatPrice(billing.prices.month)}/mo
        </button>}
        {billing.prices?.year && <button type="button" disabled={busy !== null} onClick={() => void redirectTo('/api/billing/checkout', { interval: 'year' }, 'year')} className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink/15 bg-paper px-5 py-3 text-sm font-semibold text-ink transition hover:bg-linen disabled:cursor-not-allowed disabled:opacity-50">
          {busy === 'year' && <Loader2 className="size-4 animate-spin" />}{formatPrice(billing.prices.year)}/yr{savings > 0 ? ` (save ${savings}%)` : ''}
        </button>}
      </div>
      {billing.trialAvailable && <p className="mt-2 text-xs text-ink/55">You won’t be charged until the trial ends. Cancel any time.</p>}
    </>}
    {!loading && isPlus && billing?.canManage && <button type="button" disabled={busy !== null} onClick={() => void redirectTo('/api/billing/portal', {}, 'portal')} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-ink/15 bg-paper px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-linen disabled:opacity-50">
      {busy === 'portal' && <Loader2 className="size-4 animate-spin" />}Manage billing
    </button>}
    {error && <div className="mt-3 text-sm text-red-800" role="alert"><p>{error}</p>{!billing && <button type="button" onClick={() => void load()} className="mt-1 font-semibold underline underline-offset-2">Try again</button>}</div>}
  </section>;
}
