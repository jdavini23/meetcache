import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PlanPanel from './PlanPanel';

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

const freePlan = {
  enabled: true, plan: 'free', status: null, paidByMe: false, canManage: false, trialAvailable: true, trialDays: 7,
  freeDailyLimit: 10, messagesUsedToday: 3,
  prices: { month: { amount: 599, currency: 'usd' }, year: { amount: 4900, currency: 'usd' } },
};

afterEach(() => vi.unstubAllGlobals());

describe('PlanPanel', () => {
  it('renders nothing while billing is off', async () => {
    vi.stubGlobal('fetch', vi.fn(() => json({ enabled: false })));
    const { container } = render(<PlanPanel accessToken="token" />);
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('offers the trial on both prices and sends the parent to checkout', async () => {
    const user = userEvent.setup();
    const assign = vi.fn();
    vi.stubGlobal('location', { ...window.location, assign });
    const fetchMock = vi.fn((url: string) => url === '/api/billing/checkout' ? json({ url: 'https://checkout.stripe.com/x' }) : json(freePlan));
    vi.stubGlobal('fetch', fetchMock);
    render(<PlanPanel accessToken="token" />);

    expect(await screen.findByText(/You’ve used 3 today/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /\$49\/yr \(save 32%\)/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Start 7-day free trial · \$5\.99\/mo/ }));

    expect(fetchMock).toHaveBeenCalledWith('/api/billing/checkout', expect.objectContaining({ method: 'POST', body: JSON.stringify({ interval: 'month' }) }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/x'));
  });

  it('refreshes from Stripe after checkout and shows the partner that Plus is paid for', async () => {
    const fetchMock = vi.fn((url: string) => url === '/api/billing/sync'
      ? json({ enabled: true })
      : json({ ...freePlan, plan: 'plus', status: 'trialing', trialEndsAt: '2026-12-16T12:00:00.000Z', paidByMe: false }));
    vi.stubGlobal('fetch', fetchMock);
    render(<PlanPanel accessToken="token" returnedFromCheckout />);

    expect(await screen.findByText(/Free trial until/)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/billing/sync');
    expect(screen.queryByRole('button', { name: /Manage billing/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /free trial/ })).not.toBeInTheDocument();
  });
});
