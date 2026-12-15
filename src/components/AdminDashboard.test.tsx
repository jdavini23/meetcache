import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AdminDashboard, { waitlistSourceLabel } from './AdminDashboard';

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

const row = (email: string, extra: Record<string, unknown> = {}) => ({
  email, joined_at: '2026-12-10T12:00:00Z', source: 'landing', utm_source: 'tiktok', utm_medium: null, utm_campaign: null,
  use_case_signal: null, partner_signal: null, access_granted_at: null, invite_sent_at: null, has_account: false, is_internal: false, ...extra,
});

const overview = {
  adminEmail: 'founder@example.com',
  funnel: { waitlist_signups: 4, approved: 2, invited: 2, signed_in: 1, excluded_internal: 7 },
  waitlist: [row('new@example.com'), row('test@founder.com', { is_internal: true }), row('in@example.com', { access_granted_at: '2026-12-11T00:00:00Z', invite_sent_at: '2026-12-11T00:00:05Z' })],
};

afterEach(() => vi.unstubAllGlobals());

describe('AdminDashboard', () => {
  it('lists people waiting, hides test accounts, and grants access after a confirm', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url: string, _init?: RequestInit) => url === '/api/admin/waitlist/grant' ? json({ status: 'granted' }) : json(overview));
    vi.stubGlobal('fetch', fetchMock);
    render(<AdminDashboard accessToken="token" />);

    const table = await screen.findByRole('table');
    expect(within(table).getByText('new@example.com')).toBeInTheDocument();
    expect(within(table).queryByText('test@founder.com')).not.toBeInTheDocument();
    expect(within(table).queryByText('in@example.com')).not.toBeInTheDocument();
    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer token' });

    await user.click(screen.getByRole('button', { name: 'Grant access' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Send invite/ }));

    expect(await screen.findByText(/new@example.com is approved/)).toBeInTheDocument();
    const grantCall = fetchMock.mock.calls.find(([url]) => url === '/api/admin/waitlist/grant');
    expect(JSON.parse(String(grantCall?.[1]?.body))).toEqual({ email: 'new@example.com' });
    // The list reloads after a grant.
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/admin/overview')).toHaveLength(2);
  });

  it('shows the funnel with each step as a share of the one above', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(() => json(overview)));
    render(<AdminDashboard accessToken="token" />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Funnel' }));
    expect(screen.getByText('Joined the waitlist')).toBeInTheDocument();
    expect(screen.getAllByText('50% of above').length).toBeGreaterThan(0);
    expect(screen.getByText('Your test accounts (left out)').nextElementSibling).toHaveTextContent('7');
  });

  it('tells the page when the account is not an admin', async () => {
    const onNotAdmin = vi.fn();
    vi.stubGlobal('fetch', vi.fn(() => json({ error: 'Not found.' }, 404)));
    render(<AdminDashboard accessToken="token" onNotAdmin={onNotAdmin} />);
    await vi.waitFor(() => expect(onNotAdmin).toHaveBeenCalled());
  });

  it('looks up a family and shows counts, not content', async () => {
    const user = userEvent.setup();
    const family = {
      email: 'mom@example.com', is_internal: false, waitlist: null,
      account: { created_at: '2026-12-01T00:00:00Z', signed_in_at: '2026-12-01T00:00:00Z', last_sign_in_at: '2026-12-12T00:00:00Z' },
      household: {
        created_at: '2026-12-01T00:00:00Z', open_invite: null, care_guides: 1,
        children: [{ nickname: 'Bean', birth_month: 3, birth_year: 2023, created_at: '2026-12-01T00:00:00Z', saved_memories: 2 }],
        members: [{ email: 'mom@example.com', role: 'owner', joined_at: '2026-12-01T00:00:00Z', last_sign_in_at: null, parent_messages: 12, last_message_at: '2026-12-12T00:00:00Z', active_days: 3, messages_today: 0 }],
      },
    };
    const fetchMock = vi.fn((url: string) => url.startsWith('/api/admin/family') ? json({ family }) : json(overview));
    vi.stubGlobal('fetch', fetchMock);
    render(<AdminDashboard accessToken="token" />);
    await user.click(screen.getByRole('button', { name: 'Families' }));
    await user.type(screen.getByLabelText('Parent email'), 'mom@example.com');
    await user.click(screen.getByRole('button', { name: /Look up/ }));
    expect(await screen.findByText(/Bean, .* 2 saved memories/)).toBeInTheDocument();
    expect(screen.getByText(/12 messages over 3 days/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/admin/family?email=mom%40example.com', expect.anything());
  });

  it('labels a signup by utm source, then source', () => {
    expect(waitlistSourceLabel({ utm_source: 'tiktok', source: 'landing' })).toBe('tiktok');
    expect(waitlistSourceLabel({ utm_source: null, source: 'landing' })).toBe('landing');
    expect(waitlistSourceLabel({ utm_source: null, source: null })).toBe('direct');
  });
});
