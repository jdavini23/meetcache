import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import GuidesPanel from './GuidesPanel';
import type { ChildMemory, ChildProfile } from '../lib/types';

const profile: ChildProfile = {
  id: 'profile-1', user_id: 'user-1', nickname: 'Leo', birth_month: 1, birth_year: 2023, pronouns: null,
  routines: 'Bath at 7.', challenges: 'Bedtime stalling.', parent_notes: null, created_at: '', updated_at: '',
};
const memories: ChildMemory[] = [
  { id: '2fe77944-ee05-4dd1-a589-92699b6e2278', child_profile_id: 'profile-1', memory_type: 'helps', content: 'Two pajama choices.', parent_action: 'accepted', created_at: '', updated_at: '' },
];
const savedGuide = {
  id: 'guide-1', recipient_label: 'Grandma Jo', sender_name: 'Sam', expires_at: null, revoked_at: null, basics: {},
  open_count: 2, last_opened_at: '2026-12-06T12:00:00.000Z', created_at: '', updated_at: '', created_by_me: true,
  items: [{ memory_id: null, profile_field: 'routines', section: 'routine', display_text: 'Bath at 7.' }],
};

const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

afterEach(() => vi.unstubAllGlobals());

describe('GuidesPanel', () => {
  it('drafts a guide with nothing ticked and shares only what the parent picks', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      if (url === '/api/guides' && options?.method === 'POST') return json({ guide: { ...savedGuide, open_count: 0, last_opened_at: null }, guideUrl: 'https://cache.test/g/abc' }, 201);
      return json({ guides: [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<GuidesPanel instance="desktop" accessToken="token" profile={profile} memories={memories} />);

    await user.click(screen.getByRole('button', { name: /share a guide/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('checkbox').every((box) => !(box as HTMLInputElement).checked)).toBe(true);

    await user.type(within(dialog).getByLabelText('Who is it for?'), 'Grandma Jo');
    await user.type(within(dialog).getByLabelText('Allergies'), 'Peanuts');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Two pajama choices.' }));
    const wording = within(dialog).getByLabelText('Wording for this guide');
    await user.clear(wording);
    await user.type(wording, 'Offer two pajama choices.');
    await user.click(within(dialog).getByLabelText('A week'));
    await user.click(within(dialog).getByRole('button', { name: 'Create link' }));

    const post = fetchMock.mock.calls.find(([url, options]) => url === '/api/guides' && options?.method === 'POST');
    expect(JSON.parse(post?.[1]?.body as string)).toEqual({
      recipientLabel: 'Grandma Jo',
      senderName: '',
      basics: { allergies: 'Peanuts' },
      items: [{ memoryId: memories[0].id, text: 'Offer two pajama choices.' }],
      duration: 'week',
    });
    expect(await within(dialog).findByDisplayValue('https://cache.test/g/abc')).toBeInTheDocument();
    expect(screen.getByText('Not opened yet', { exact: false })).toBeInTheDocument();
  });

  it('lists guides with opens and turns one off after confirming', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      if (options?.method === 'PATCH') return json({ guide: { ...savedGuide, revoked_at: '2026-12-07T00:00:00.000Z' } });
      return json({ guides: [savedGuide] });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<GuidesPanel instance="desktop" accessToken="token" profile={profile} memories={memories} />);

    expect(await screen.findByText(/Works until you turn it off · Opened 2 times/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn off' }));
    await user.click(screen.getByRole('button', { name: 'Turn off' }));

    expect(fetchMock).toHaveBeenCalledWith('/api/guides/guide-1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ revoked: true }) }));
    expect(await screen.findByText(/Turned off/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('makes a new link after warning that the old one stops working', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      if (url === '/api/guides/guide-1/link') return json({ guide: savedGuide, guideUrl: 'https://cache.test/g/new' }, 201);
      return json({ guides: [savedGuide] });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<GuidesPanel instance="desktop" accessToken="token" profile={profile} memories={memories} />);

    await user.click(await screen.findByRole('button', { name: 'New link' }));
    expect(screen.getByText(/will stop working/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Make new link' }));

    expect(fetchMock).toHaveBeenCalledWith('/api/guides/guide-1/link', expect.objectContaining({ method: 'POST' }));
    expect(await screen.findByDisplayValue('https://cache.test/g/new')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByDisplayValue('https://cache.test/g/new')).not.toBeInTheDocument();
  });

  it('edits a guide with its saved choices ticked', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(() => json({ guides: [savedGuide] })));
    render(<GuidesPanel instance="desktop" accessToken="token" profile={profile} memories={memories} />);

    await user.click(await screen.findByRole('button', { name: 'Edit' }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('checkbox', { name: 'Bath at 7.' })).toBeChecked();
    expect(within(dialog).getByRole('checkbox', { name: 'Two pajama choices.' })).not.toBeChecked();
    expect(within(dialog).getByLabelText('Keep it until I turn it off')).toBeChecked();
  });
});
