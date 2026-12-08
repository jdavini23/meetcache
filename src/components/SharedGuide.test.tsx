import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import SharedGuide from './SharedGuide';

const token = 'a'.repeat(43);

function mockGuide(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('SharedGuide', () => {
  it('shows the basics first, then sections in the parent’s order', async () => {
    const fetchMock = mockGuide(200, { guide: {
      recipient_label: 'Grandma Jo',
      sender_name: 'Sam',
      nickname: 'Leo',
      birth_month: 1,
      birth_year: 2023,
      pronouns: null,
      basics: { allergies: 'Peanuts', emergency_contacts: 'Sam: 555-0100' },
      items: [
        { section: 'helps', text: 'Two pajama choices, one book, lights out.' },
        { section: 'routine', text: 'Bath at 7.' },
      ],
    } });

    render(<SharedGuide token={token} />);

    expect(await screen.findByRole('heading', { name: 'Caring for Leo' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/g/${token}`, expect.objectContaining({ cache: 'no-store', referrerPolicy: 'no-referrer' }));
    const headings = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(headings).toEqual(['The basics', 'What usually works', 'Routines']);
    const basics = screen.getByRole('region', { name: 'The basics' });
    expect(within(basics).getAllByRole('term').map((term) => term.textContent)).toEqual(['Emergency contacts', 'Allergies']);
    expect(screen.getByText(/Shared by Sam with Cache\. Sam can update or turn off this guide at any time\./)).toBeInTheDocument();
    // The title is set in an effect, which can run after the heading has rendered.
    await waitFor(() => expect(document.title).toBe('Caring for Leo'));
  });

  it('reveals nothing when the guide is off', async () => {
    mockGuide(404, { error: 'This guide is no longer shared.', code: 'guide_unavailable' });

    render(<SharedGuide token={token} />);

    expect(await screen.findByRole('heading', { name: 'This guide is no longer shared' })).toBeInTheDocument();
  });

  it('does not call the API for a malformed link', () => {
    const fetchMock = mockGuide(200, {});
    render(<SharedGuide token={null} />);
    expect(screen.getByRole('heading', { name: 'This guide is no longer shared' })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
