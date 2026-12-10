import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CacheApp from './CacheApp';

const { getSession, onAuthStateChange, signInWithOtp, signOut, from } = vi.hoisted(() => ({
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signInWithOtp: vi.fn(),
  signOut: vi.fn(),
  from: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getSession, onAuthStateChange, signInWithOtp, signOut },
    from,
  },
}));

function queryResult(data: unknown, error: Error | null = null) {
  const result = { data, error };
  const query: Record<string, unknown> & PromiseLike<typeof result> = {
    select: vi.fn(),
    eq: vi.fn(),
    order: vi.fn(),
    limit: vi.fn(),
    lt: vi.fn(),
    in: vi.fn(),
    maybeSingle: vi.fn(),
    single: vi.fn(),
    then: (onfulfilled, onrejected) => Promise.resolve(result).then(onfulfilled, onrejected),
  };
  for (const method of ['select', 'eq', 'order', 'limit', 'lt', 'in']) (query[method] as ReturnType<typeof vi.fn>).mockReturnValue(query);
  (query.maybeSingle as ReturnType<typeof vi.fn>).mockResolvedValue(result);
  (query.single as ReturnType<typeof vi.fn>).mockResolvedValue(result);
  return query;
}

const savedProfile = {
  id: 'profile-1', user_id: 'user-1', nickname: 'Milo', birth_month: 7, birth_year: 2023,
  pronouns: null, routines: 'Preschool', challenges: 'Transitions', parent_notes: null,
  created_at: '2026-01-01T00:00:00.000Z', updated_at: '2026-01-01T00:00:00.000Z',
};

describe('CacheApp', () => {
  beforeEach(() => {
    getSession.mockReset();
    onAuthStateChange.mockReset();
    signInWithOtp.mockReset();
    signOut.mockReset();
    from.mockReset();
    getSession.mockResolvedValue({ data: { session: null } });
    onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('prefills the sign-in email from an invite link', async () => {
    window.history.replaceState(null, '', '/app?email=invited%40example.com');
    render(<CacheApp />);
    expect(await screen.findByPlaceholderText('you@example.com')).toHaveValue('invited@example.com');
    window.history.replaceState(null, '', '/');
  });

  it('keeps a partner invite through sign-in and strips it from the address bar', async () => {
    window.localStorage.clear();
    window.history.replaceState(null, '', `/app?email=sam%40example.com&invite=${'t'.repeat(43)}`);
    render(<CacheApp />);

    expect(await screen.findByText(/your partner invited you to share cache/i)).toBeInTheDocument();
    expect(window.location.search).toBe('?email=sam%40example.com');
    expect(window.localStorage.getItem('cache-partner-invite')).toBe('t'.repeat(43));
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('accepts a stored partner invite after sign-in and shows the shared family', async () => {
    window.localStorage.setItem('cache-partner-invite', 'u'.repeat(43));
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/household/accept') return Promise.resolve(new Response(JSON.stringify({ result: { status: 'joined' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url === '/api/household') return Promise.resolve(new Response(JSON.stringify({ household: { members: [
        { id: 'user-1', role: 'partner', is_me: true, email: 'sam@example.com', joined_at: '2026-12-02T00:00:00.000Z' },
        { id: 'user-2', role: 'owner', is_me: false, email: 'joe@example.com', joined_at: '2026-12-01T00:00:00.000Z' },
      ], invite: null } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url === '/api/memories') return Promise.resolve(new Response(JSON.stringify({ memories: [
        { id: 'memory-1', child_profile_id: 'profile-1', memory_type: 'helps', content: 'Singing helps at bedtime.', parent_action: 'accepted', added_by_me: false, created_at: '', updated_at: '' },
      ], limit: 12 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });
    vi.stubGlobal('fetch', fetchMock);
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });

    render(<CacheApp />);

    expect(await screen.findByText(/you joined your partner’s family/i)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/household/accept', expect.objectContaining({ method: 'POST', body: JSON.stringify({ token: 'u'.repeat(43), replaceOwnFamily: false }) }));
    expect(window.localStorage.getItem('cache-partner-invite')).toBeNull();
    expect((await screen.findAllByText('joe@example.com')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('Added by your partner')).length).toBeGreaterThan(0);
  });

  it('asks before replacing a parent’s own profile when they accept an invite', async () => {
    const user = userEvent.setup();
    window.localStorage.setItem('cache-partner-invite', 'v'.repeat(43));
    const acceptBodies: string[] = [];
    const fetchMock = vi.fn((url: string, options?: RequestInit) => {
      if (url === '/api/household/accept') {
        acceptBodies.push(options?.body as string);
        return Promise.resolve(acceptBodies.length === 1
          ? new Response(JSON.stringify({ error: 'You already set up a child profile.', code: 'has_own_family' }), { status: 409, headers: { 'Content-Type': 'application/json' } })
          : new Response(JSON.stringify({ result: { status: 'joined' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      if (url === '/api/household') return Promise.resolve(new Response(JSON.stringify({ household: null }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url === '/api/memories') return Promise.resolve(new Response(JSON.stringify({ memories: [], limit: 12 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });
    vi.stubGlobal('fetch', fetchMock);
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });

    render(<CacheApp />);

    const dialog = await screen.findByRole('dialog', { name: /join your partner’s family/i });
    expect(window.localStorage.getItem('cache-partner-invite')).toBe('v'.repeat(43));
    await user.click(within(dialog).getByRole('button', { name: /join and replace mine/i }));

    expect(await screen.findByText(/you joined your partner’s family/i)).toBeInTheDocument();
    expect(JSON.parse(acceptBodies[1])).toEqual({ token: 'v'.repeat(43), replaceOwnFamily: true });
    expect(window.localStorage.getItem('cache-partner-invite')).toBeNull();
  });

  it('requests a magic link from the signed-out app', async () => {
    const user = userEvent.setup();
    signInWithOtp.mockResolvedValue({ error: null });
    render(<CacheApp />);

    await user.type(await screen.findByPlaceholderText('you@example.com'), 'parent@example.com');
    await user.click(screen.getByRole('button', { name: /send sign-in link/i }));

    expect(signInWithOtp).toHaveBeenCalledWith(expect.objectContaining({ email: 'parent@example.com' }));
    expect(await screen.findByText('Check your email for a secure sign-in link.')).toBeInTheDocument();
  });

  it('shows an invite-only panel with a prefilled waitlist form when the email is not approved', async () => {
    const user = userEvent.setup();
    signInWithOtp.mockResolvedValue({ error: { status: 403, message: 'Cache is invite-only right now.' } });
    const insert = vi.fn().mockResolvedValue({ error: null });
    from.mockReturnValue({ insert });
    render(<CacheApp />);

    await user.type(await screen.findByPlaceholderText('you@example.com'), 'stranger@example.com');
    await user.click(screen.getByRole('button', { name: /send sign-in link/i }));

    expect(await screen.findByRole('heading', { name: /cache is invite-only for now/i })).toBeInTheDocument();
    expect(screen.queryByText('Check your email for a secure sign-in link.')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('your@email.com')).toHaveValue('stranger@example.com');

    await user.click(screen.getByRole('button', { name: /join the waitlist/i }));
    expect(from).toHaveBeenCalledWith('waitlist');
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ email: 'stranger@example.com', source: 'app-gate' }));

    await user.click(await screen.findByRole('button', { name: /skip question/i }));
    await user.click(screen.getByRole('button', { name: /try a different email/i }));
    expect(screen.getByRole('button', { name: /send sign-in link/i })).toBeInTheDocument();
  });

  it('keeps the generic error for other sign-in failures', async () => {
    const user = userEvent.setup();
    signInWithOtp.mockResolvedValue({ error: { status: 500, message: 'Internal error' } });
    render(<CacheApp />);

    await user.type(await screen.findByPlaceholderText('you@example.com'), 'parent@example.com');
    await user.click(screen.getByRole('button', { name: /send sign-in link/i }));

    expect(await screen.findByText(/could not send that sign-in link/i)).toBeInTheDocument();
  });

  it('keeps invalid onboarding data in the form with an inline validation summary', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    const profileQuery = { select: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) })) };
    from.mockReturnValue(profileQuery);
    render(<CacheApp />);

    const nickname = await screen.findByPlaceholderText('Milo');
    fireEvent.change(nickname, { target: { value: 'Milo' } });
    fireEvent.submit(nickname.closest('form')!);

    expect(await screen.findByText('A few things need a look. Check the fields marked below.')).toBeInTheDocument();
    expect(screen.getByText('General parenting guidance only. For urgent or health concerns, contact a professional or emergency services.')).toBeInTheDocument();
    expect(screen.getByText('Choose a birth month and year.')).toBeInTheDocument();
    expect(nickname).toHaveValue('Milo');
    expect(screen.getByLabelText('Birth month')).toHaveFocus();
  });

  it('keeps optional context hidden until a parent asks to add it', async () => {
    const user = userEvent.setup();
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    const profileQuery = { select: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) })) };
    from.mockReturnValue(profileQuery);
    render(<CacheApp />);

    const optionalDetails = await screen.findByRole('button', { name: /optional details/i });
    expect(optionalDetails).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByLabelText(/what have you already tried/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/pronouns/i)).not.toBeInTheDocument();

    await user.click(optionalDetails);
    expect(optionalDetails).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText(/pronouns/i)).toBeInTheDocument();
    expect(screen.getByText('0 / 2000')).toBeInTheDocument();
  });

  it('opens existing optional context in the accessible editor and returns focus after closing', async () => {
    const user = userEvent.setup();
    const detailedProfile = { ...savedProfile, pronouns: 'they/them', parent_notes: 'A calm routine helps.' };
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(detailedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    const editButton = await screen.findByRole('button', { name: /edit saved context/i });
    await user.click(editButton);
    expect(screen.getByRole('dialog', { name: /update milo’s context/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /optional details/i })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText(/pronouns/i)).toHaveValue('they/them');

    const closeButton = screen.getByRole('button', { name: 'Close context editor' });
    expect(closeButton).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /update milo’s context/i })).not.toBeInTheDocument();
    expect(editButton).toHaveFocus();
  });

  it('opens the mobile saved-context drawer with tabs that respond to arrow keys', async () => {
    const user = userEvent.setup();
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    await user.click(await screen.findByRole('button', { name: 'Open Milo’s saved context' }));
    const drawer = screen.getByRole('dialog', { name: "Milo's saved context" });
    const aboutTab = within(drawer).getByRole('tab', { name: 'About' });
    expect(aboutTab).toHaveAttribute('aria-selected', 'true');

    aboutTab.focus();
    await user.keyboard('{ArrowRight}');
    const notesTab = within(drawer).getByRole('tab', { name: 'Notes' });
    expect(notesTab).toHaveAttribute('aria-selected', 'true');
    expect(notesTab).toHaveFocus();
    expect(within(drawer).getByRole('heading', { name: 'What Cache remembers' })).toBeInTheDocument();

    await user.keyboard('{End}');
    expect(within(drawer).getByRole('tab', { name: 'Family' })).toHaveAttribute('aria-selected', 'true');
    await user.click(within(drawer).getByRole('button', { name: 'Close saved context' }));
    expect(screen.queryByRole('dialog', { name: "Milo's saved context" })).not.toBeInTheDocument();
  });

  it('keeps Tab inside the saved-context drawer when inactive tabs come last in the DOM', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ memories: [], limit: 12, suggestions: [], household: null }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    await user.click(await screen.findByRole('button', { name: 'Open Milo’s saved context' }));
    const drawer = screen.getByRole('dialog', { name: "Milo's saved context" });
    await user.click(within(drawer).getByRole('tab', { name: 'Family' }));
    await user.click(within(drawer).getByRole('tab', { name: 'Notes' }));

    const tabbable = Array.from(drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea, input, select, [tabindex]'))
      .filter((element) => element.tabIndex >= 0);
    tabbable[tabbable.length - 1].focus();
    await user.tab();
    expect(drawer).toContainElement(document.activeElement as HTMLElement);
    expect(within(drawer).getByRole('button', { name: 'Close saved context' })).toHaveFocus();
  });

  it('traps focus in account settings and resets deletion confirmation when closed', async () => {
    const user = userEvent.setup();
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([{ id: 'assistant-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: '**Try this first:** Pause.', created_at: '2026-01-01T00:00:00.000Z' }]);
    });
    render(<CacheApp />);

    expect(await screen.findByText('Talking about Milo')).toBeInTheDocument();
    expect(screen.getByText('Try this first:')).toBeInTheDocument();
    const accountButton = screen.getByRole('button', { name: 'Account' });
    await user.click(accountButton);

    const deleteButton = screen.getByRole('button', { name: /delete my account and data/i });
    expect(deleteButton).toBeDisabled();
    const closeButton = screen.getByRole('button', { name: 'Close account settings' });
    const confirmationInput = screen.getByLabelText('Type DELETE to confirm');
    expect(closeButton).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(confirmationInput).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeButton).toHaveFocus();

    await user.type(confirmationInput, 'DELETE');
    expect(deleteButton).toBeEnabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(accountButton).toHaveFocus();

    await user.click(accountButton);
    expect(screen.getByLabelText('Type DELETE to confirm')).toHaveValue('');
  });

  it('populates the focused composer from a starter prompt and preserves a Shift+Enter newline', async () => {
    const user = userEvent.setup();
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    await user.click(await screen.findByRole('button', { name: 'Help me think through a hard moment with Milo.' }));
    const input = screen.getByLabelText('Message Cache');
    expect(input).toHaveFocus();
    expect(input).toHaveValue('Help me think through a hard moment with Milo.');

    await user.keyboard('{Shift>}{Enter}{/Shift}One more detail');
    expect(input).toHaveValue('Help me think through a hard moment with Milo.\nOne more detail');
  });

  it('keeps the latest reply in view when content below it loads afterwards', async () => {
    const observed: { callback: ResizeObserverCallback; target?: Element }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      private entry: { callback: ResizeObserverCallback; target?: Element };
      constructor(callback: ResizeObserverCallback) { this.entry = { callback }; observed.push(this.entry); }
      observe(target: Element) { this.entry.target = target; }
      disconnect() {}
      unobserve() {}
    });
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      if (table === 'messages') return queryResult([{ id: 'assistant-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try a visual timer.', created_at: '2026-01-01T00:00:00.000Z' }]);
      return queryResult([]);
    });
    render(<CacheApp />);
    await screen.findByText('Try a visual timer.');

    // The observer attaches in an effect that can run after the reply first renders.
    let conversation: (typeof observed)[number] | undefined;
    await waitFor(() => {
      conversation = observed.find((entry) => entry.target?.contains(screen.getByText('Try a visual timer.')));
      expect(conversation?.target).toBeDefined();
    });
    const target = conversation!.target as HTMLElement;
    const scrollIntoView = vi.mocked(HTMLElement.prototype.scrollIntoView);
    scrollIntoView.mockClear();

    Object.defineProperty(target, 'offsetHeight', { configurable: true, value: 900 });
    conversation!.callback([], {} as ResizeObserver);
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'end' });

    scrollIntoView.mockClear();
    Object.defineProperty(target, 'offsetHeight', { configurable: true, value: 600 });
    conversation!.callback([], {} as ResizeObserver);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it('shows persisted memory suggestions below the related Cache reply and dismisses one explicitly', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn((url: string) => {
      if (url.startsWith('/api/memory-suggestions?')) {
        return Promise.resolve(new Response(JSON.stringify({ suggestions: [{
          id: 'suggestion-1', assistant_message_id: 'assistant-1', suggested_type: 'trigger',
          suggested_content: 'Transitions are harder after screen time.', decision: 'pending',
        }] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }
      return Promise.resolve(new Response(JSON.stringify({ result: { decision: 'rejected' } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    });
    vi.stubGlobal('fetch', fetchMock);
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([{ id: 'assistant-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try a visual timer.', created_at: '2026-01-01T00:00:00.000Z' }]);
    });
    render(<CacheApp />);

    expect(await screen.findByText('Remember this for next time?')).toBeInTheDocument();
    expect(screen.getByText('Transitions are harder after screen time.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Not now' }));
    expect(fetchMock).toHaveBeenCalledWith('/api/memory-suggestions/suggestion-1', expect.objectContaining({ method: 'PATCH' }));
    expect(screen.queryByText('Transitions are harder after screen time.')).not.toBeInTheDocument();
  });

  it('shows an expandable disclosure beneath a reply that used saved context after reload', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ suggestions: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })));
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      if (table === 'messages') return queryResult([{
        id: 'assistant-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant',
        content: 'Try a visual timer.', created_at: '2026-01-01T00:00:00.000Z',
      }]);
      if (table === 'memory_message_uses') return queryResult([{
        assistant_message_id: 'assistant-1', child_memory_id: 'memory-1', memory_type_snapshot: 'helps',
        content_snapshot: 'A visual timer helps with transitions.',
      }]);
      return queryResult([]);
    });
    render(<CacheApp />);

    const disclosure = await screen.findByText('Used 1 saved note');
    const details = disclosure.closest('details');
    expect(details).not.toHaveAttribute('open');
    await user.click(disclosure);
    expect(details).toHaveAttribute('open');
    expect(screen.getByText('A visual timer helps with transitions.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/product-events', expect.objectContaining({
      body: expect.stringContaining('"eventName":"memory_use_disclosure_opened","subjectId":"assistant-1"'),
    }));
  });

  it('records one app session event per browser tab, reusing its ID across reloads', async () => {
    window.sessionStorage.clear();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ suggestions: [] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    const sessionEventBodies = () => fetchMock.mock.calls
      .filter(([url]) => url === '/api/product-events')
      .map(([, options]) => JSON.parse((options as RequestInit).body as string));

    const first = render(<CacheApp />);
    await screen.findByPlaceholderText('What happened?');
    first.unmount();
    render(<CacheApp />);
    await screen.findByPlaceholderText('What happened?');

    const bodies = sessionEventBodies();
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toEqual(expect.objectContaining({ eventName: 'app_session_started', subjectId: 'profile-1' }));
    expect(bodies[1].clientEventId).toBe(bodies[0].clientEventId);
    expect(fetchMock.mock.calls.find(([url]) => url === '/api/product-events')?.[1]).toEqual(expect.objectContaining({
      headers: expect.objectContaining({ Authorization: 'Bearer token' }),
    }));
  });

  it('sends a composer draft with Enter and clears it after a successful response', async () => {
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471') });
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.startsWith('/api/memory-suggestions')) return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return Promise.resolve(new Response(JSON.stringify({
        parentMessage: { id: 'parent-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'parent', content: 'What should I try?', created_at: '2026-01-01T00:00:00.000Z' },
        message: { id: 'assistant-2', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try one calm step.', created_at: '2026-01-01T00:00:01.000Z' },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }));
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    const input = await screen.findByLabelText('Message Cache');
    fireEvent.change(input, { target: { value: 'What should I try?' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(input).toHaveValue('');
    expect(await screen.findByText('Try one calm step.')).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(fetch).toHaveBeenCalledWith('/api/chat', expect.objectContaining({ method: 'POST' }));
  });

  it('keeps an in-flight reply going when Supabase refreshes the session', async () => {
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471') });
    let resolveChat!: (response: Response) => void;
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === '/api/chat') return new Promise<Response>((resolve) => { resolveChat = resolve; });
      return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }));
    const session = { access_token: 'token', user: { id: 'user-1' } };
    getSession.mockResolvedValue({ data: { session } });
    let authListener!: (event: string, nextSession: unknown) => void;
    onAuthStateChange.mockImplementation((callback: typeof authListener) => {
      authListener = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    const pendingParent = { id: 'parent-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'parent', content: 'What should I try?', client_request_id: 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471', response_status: 'pending', created_at: '2026-01-01T00:00:00.000Z' };
    let sent = false;
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      if (table === 'messages') return queryResult(sent ? [pendingParent] : []);
      return queryResult([]);
    });
    render(<CacheApp />);
    act(() => authListener('INITIAL_SESSION', session));

    const input = await screen.findByLabelText('Message Cache');
    fireEvent.change(input, { target: { value: 'What should I try?' } });
    fireEvent.submit(input.closest('form')!);
    sent = true;
    expect(await screen.findByText('Cache is thinking')).toBeInTheDocument();

    act(() => authListener('TOKEN_REFRESHED', { ...session, access_token: 'token-2' }));
    act(() => authListener('SIGNED_IN', { ...session, access_token: 'token-2' }));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/didn’t finish replying/)).not.toBeInTheDocument();

    resolveChat(new Response(JSON.stringify({
      parentMessage: pendingParent,
      message: { id: 'assistant-2', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try one calm step.', created_at: '2026-01-01T00:00:01.000Z' },
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    expect(await screen.findByText('Try one calm step.')).toBeInTheDocument();
    expect(screen.getAllByText('What should I try?')).toHaveLength(1);
    expect(screen.queryByText(/didn’t finish replying/)).not.toBeInTheDocument();
  });

  describe('long conversations', () => {
    const at = (index: number) => new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString();
    const message = (index: number) => ({
      id: `message-${index}`, conversation_id: 'conversation-1', user_id: 'user-1',
      role: index % 2 ? 'assistant' : 'parent', content: `Message ${index}`, created_at: at(index),
    });

    it('loads the latest 50 messages and pages back on request', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
      getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
      const newest = Array.from({ length: 51 }, (_, index) => message(60 - index));
      const older = Array.from({ length: 10 }, (_, index) => message(9 - index));
      const messageQueries: ReturnType<typeof queryResult>[] = [];
      const memoryUseQueries: ReturnType<typeof queryResult>[] = [];
      from.mockImplementation((table: string) => {
        if (table === 'child_profiles') return queryResult(savedProfile);
        if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        if (table === 'messages') {
          const query = queryResult(messageQueries.length ? older : newest);
          messageQueries.push(query);
          return query;
        }
        if (table === 'memory_message_uses') {
          const query = queryResult([]);
          memoryUseQueries.push(query);
          return query;
        }
        return queryResult([]);
      });
      render(<CacheApp />);

      expect(await screen.findByText('Message 60')).toBeInTheDocument();
      expect(screen.getByText('Message 11')).toBeInTheDocument();
      expect(screen.queryByText('Message 10')).not.toBeInTheDocument();
      expect(messageQueries[0].order).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(messageQueries[0].limit).toHaveBeenCalledWith(51);
      expect(memoryUseQueries[0].in).toHaveBeenCalledWith('assistant_message_id', expect.arrayContaining(['message-11', 'message-59']));
      const shown = screen.getAllByText(/^Message \d+$/).map((element) => element.textContent?.match(/Message \d+/)?.[0]);
      expect(shown[0]).toBe('Message 11');
      expect(shown.at(-1)).toBe('Message 60');

      fireEvent.click(screen.getByRole('button', { name: 'Show earlier messages' }));

      expect(await screen.findByText('Message 0')).toBeInTheDocument();
      expect(messageQueries[1].lt).toHaveBeenCalledWith('created_at', at(11));
      expect(screen.getAllByText(/^Message \d+$/).map((element) => element.textContent?.match(/Message \d+/)?.[0])[0]).toBe('Message 0');
      expect(screen.queryByRole('button', { name: 'Show earlier messages' })).not.toBeInTheDocument();
    });

    it('does not offer earlier messages for a short conversation', async () => {
      getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
      from.mockImplementation((table: string) => {
        if (table === 'child_profiles') return queryResult(savedProfile);
        if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        if (table === 'messages') return queryResult([message(1), message(0)]);
        return queryResult([]);
      });
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }))));
      render(<CacheApp />);

      expect(await screen.findByText('Message 1')).toBeInTheDocument();
      expect(screen.getAllByText(/^Message \d+$/).map((element) => element.textContent?.match(/Message \d+/)?.[0])).toEqual(['Message 0', 'Message 1']);
      expect(screen.queryByRole('button', { name: 'Show earlier messages' })).not.toBeInTheDocument();
    });
  });

  describe('a reply left unfinished by a reload', () => {
    const requestId = 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471';
    const savedParent = (overrides: Record<string, unknown>) => ({
      id: 'parent-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'parent',
      content: 'What should I try?', client_request_id: requestId, ...overrides,
    });
    const reply = { id: 'assistant-2', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try one calm step.', created_at: new Date().toISOString() };

    function loadWith(parent: Record<string, unknown>) {
      const chatBodies: Array<{ clientRequestId: string }> = [];
      vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => {
        if (url === '/api/chat') {
          chatBodies.push(JSON.parse(options?.body as string));
          return Promise.resolve(new Response(JSON.stringify({ parentMessage: { ...parent, response_status: 'completed' }, message: reply }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        }
        return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      }));
      getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
      from.mockImplementation((table: string) => {
        if (table === 'child_profiles') return queryResult(savedProfile);
        if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        if (table === 'messages') return queryResult([parent]);
        return queryResult([]);
      });
      render(<CacheApp />);
      return chatBodies;
    }

    it('picks a reply that is still being written back up without asking', async () => {
      const startedAt = new Date(Date.now() - 20_000).toISOString();
      const chatBodies = loadWith(savedParent({ response_status: 'pending', created_at: startedAt, processing_started_at: startedAt }));

      expect(await screen.findByText('Try one calm step.')).toBeInTheDocument();
      expect(chatBodies).toEqual([expect.objectContaining({ clientRequestId: requestId })]);
      expect(screen.getAllByText('What should I try?')).toHaveLength(1);
      expect(screen.queryByText(/didn’t finish replying/)).not.toBeInTheDocument();
    });

    it('asks before retrying a reply that failed', async () => {
      const chatBodies = loadWith(savedParent({ response_status: 'failed', created_at: new Date().toISOString() }));

      expect(await screen.findByText(/didn’t finish replying/)).toBeInTheDocument();
      expect(chatBodies).toHaveLength(0);
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Try one calm step.')).toBeInTheDocument();
      expect(screen.getAllByText('What should I try?')).toHaveLength(1);
    });

    it('asks before retrying a request that has been pending too long to still be running', async () => {
      const startedAt = new Date(Date.now() - 10 * 60_000).toISOString();
      const chatBodies = loadWith(savedParent({ response_status: 'pending', created_at: startedAt, processing_started_at: startedAt }));

      expect(await screen.findByText(/didn’t finish replying/)).toBeInTheDocument();
      expect(chatBodies).toHaveLength(0);
    });
  });

  describe('streamed replies', () => {
    const encoder = new TextEncoder();
    const sse = (event: string, data: unknown) => encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const streamedParent = { id: 'parent-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'parent', content: 'What should I try?', created_at: '2026-01-01T00:00:00.000Z' };
    const streamedAssistant = { id: 'assistant-2', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try one calm step. Then breathe together.', created_at: '2026-01-01T00:00:01.000Z' };

    function setUpChat(chatResponses: Array<() => Response>) {
      vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471') });
      const fetchMock = vi.fn((url: string, _options?: RequestInit) => {
        if (url === '/api/chat') return Promise.resolve((chatResponses.shift() ?? chatResponses[0])());
        return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      });
      vi.stubGlobal('fetch', fetchMock);
      getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
      from.mockImplementation((table: string) => {
        if (table === 'child_profiles') return queryResult(savedProfile);
        if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        return queryResult([]);
      });
      return fetchMock;
    }

    async function send() {
      const input = await screen.findByLabelText('Message Cache');
      fireEvent.change(input, { target: { value: 'What should I try?' } });
      fireEvent.submit(input.closest('form')!);
    }

    it('shows the reply as it streams, then replaces it with the saved message', async () => {
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({ start(streamController) { controller = streamController; } });
      const fetchMock = setUpChat([() => new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })]);
      render(<CacheApp />);
      await send();

      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/chat', expect.objectContaining({
        headers: expect.objectContaining({ Accept: 'text/event-stream, application/json' }),
      })));
      controller.enqueue(sse('delta', { text: 'Try one calm' }));
      expect(await screen.findByTestId('streaming-reply')).toHaveTextContent('Try one calm');
      expect(screen.queryByText('Cache is thinking')).not.toBeInTheDocument();

      controller.enqueue(sse('delta', { text: ' step.' }));
      await waitFor(() => expect(screen.getByTestId('streaming-reply')).toHaveTextContent('Try one calm step.'));

      controller.enqueue(sse('done', { parentMessage: streamedParent, message: streamedAssistant }));
      controller.close();
      expect(await screen.findByText('Try one calm step. Then breathe together.')).toBeInTheDocument();
      expect(screen.queryByTestId('streaming-reply')).not.toBeInTheDocument();
    });

    it('shows the server error from a failed stream and offers a retry', async () => {
      setUpChat([() => new Response(new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(sse('delta', { text: 'Try' }));
          controller.enqueue(sse('error', { error: 'Cache couldn’t reply just now. Your message is still here. Try again.', requestId: 'request-9' }));
          controller.close();
        },
      }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } })]);
      render(<CacheApp />);
      await send();

      expect(await screen.findByText(/Cache couldn’t reply just now/)).toHaveTextContent('request-9');
      expect(screen.queryByTestId('streaming-reply')).not.toBeInTheDocument();
    });

    it('retries a dropped stream with the same request ID and uses the saved reply', async () => {
      const fetchMock = setUpChat([
        () => new Response(new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(sse('delta', { text: 'Try one' }));
            controller.close();
          },
        }), { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
        () => new Response(JSON.stringify({ parentMessage: streamedParent, message: streamedAssistant }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      ]);
      render(<CacheApp />);
      await send();

      expect(await screen.findByText('Try one calm step. Then breathe together.', undefined, { timeout: 3000 })).toBeInTheDocument();
      const chatBodies = fetchMock.mock.calls.filter(([url]) => url === '/api/chat').map(([, options]) => JSON.parse((options as RequestInit).body as string));
      expect(chatBodies).toHaveLength(2);
      expect(chatBodies[1].clientRequestId).toBe(chatBodies[0].clientRequestId);
    });
  });

  it('aborts hanging chat attempts and retries with the original idempotency ID', async () => {
    const pendingRequests: RequestInit[] = [];
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471') });
    vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => {
      if (url.startsWith('/api/memory-suggestions')) return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url === '/api/product-events') return Promise.resolve(new Response(null, { status: 204 }));
      if (url === '/api/memories') return Promise.resolve(new Response(JSON.stringify({ memories: [], limit: 12 }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url === '/api/household') return Promise.resolve(new Response(JSON.stringify({ household: null }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      if (url === '/api/guides') return Promise.resolve(new Response(JSON.stringify({ guides: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
      return new Promise<Response>((_resolve, reject) => {
      pendingRequests.push(options ?? {});
      options?.signal?.addEventListener('abort', () => reject(new DOMException('Request aborted', 'AbortError')));
      });
    }));
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    const input = await screen.findByLabelText('Message Cache');
    vi.useFakeTimers();
    fireEvent.change(input, { target: { value: 'What should I try?' } });
    fireEvent.submit(input.closest('form')!);
    await act(async () => {
      await Promise.resolve();
    });
    expect(pendingRequests).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100_000);
    });

    expect(pendingRequests.length).toBeGreaterThan(1);
    expect(pendingRequests[0].signal?.aborted).toBe(true);
    expect(pendingRequests.every((request) => JSON.parse(request.body as string).clientRequestId === 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471')).toBe(true);
    expect(screen.getByText(/this is taking longer than usual/i)).toBeInTheDocument();
  });

  it('splits an age outside 1 through 6 into too young and too old', async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockReturnValue({ select: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }) })) });
    render(<CacheApp />);

    fireEvent.change(await screen.findByPlaceholderText('Milo'), { target: { value: 'Milo' } });
    fireEvent.change(screen.getByLabelText('Birth month'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Birth year'), { target: { value: String(new Date().getFullYear()) } });
    fireEvent.submit(screen.getByPlaceholderText('Milo').closest('form')!);
    expect(await screen.findByText(/isn’t ready for babies yet/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Birth month'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Birth year'), { target: { value: String(new Date().getFullYear() - 7) } });
    fireEvent.submit(screen.getByPlaceholderText('Milo').closest('form')!);
    expect(await screen.findByText(/can’t help with this age yet/)).toBeInTheDocument();
  });

  it('saves what a parent has already tried inside other notes, and restores it in the editor', async () => {
    const user = userEvent.setup();
    const inserted = vi.fn();
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    const storedProfile = {
      ...savedProfile,
      parent_notes: 'Already tried:\nA sticker chart\n\nLoves trucks',
    };
    from.mockImplementation((table: string) => {
      if (table !== 'child_profiles') {
        const conversation = queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        conversation.insert = vi.fn(() => conversation);
        return table === 'conversations' ? conversation : queryResult([]);
      }
      return {
        select: vi.fn(() => ({ maybeSingle: vi.fn().mockResolvedValue({ data: storedProfile, error: null }) })),
        update: vi.fn((payload: unknown) => {
          inserted(payload);
          return { eq: vi.fn(() => ({ select: vi.fn(() => ({ single: vi.fn().mockResolvedValue({ data: { ...storedProfile, ...(payload as object) }, error: null }) })) })) };
        }),
      };
    });
    render(<CacheApp />);

    await user.click(await screen.findByRole('button', { name: /edit saved context/i }));
    const tried = screen.getByLabelText(/what have you already tried/i);
    expect(tried).toHaveValue('A sticker chart');
    expect(screen.getByLabelText(/anything else cache should know/i)).toHaveValue('Loves trucks');
    await user.clear(tried);
    await user.type(tried, 'An earlier bedtime');
    await user.click(screen.getByRole('button', { name: 'Save context' }));

    expect(inserted).toHaveBeenCalledWith(expect.objectContaining({
      parent_notes: 'Already tried:\nAn earlier bedtime\n\nLoves trucks',
    }));
  });

  it('adds a minute wait to a short break and leaves the daily limit without one', async () => {
    vi.stubGlobal('crypto', { randomUUID: vi.fn(() => 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471') });
    const responses = [
      new Response(JSON.stringify({ error: 'Cache needs a short break.' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '120' } }),
      new Response(JSON.stringify({ error: 'You’ve reached today’s message limit. Cache will be ready again tomorrow.' }), { status: 429, headers: { 'Content-Type': 'application/json', 'Retry-After': '3600' } }),
    ];
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url === '/api/chat') return Promise.resolve(responses.shift() ?? responses[0]);
      return Promise.resolve(new Response(JSON.stringify({ suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }));
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    const input = await screen.findByLabelText('Message Cache');
    fireEvent.change(input, { target: { value: 'What should I try?' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByText('Cache needs a short break. Try again in about 2 minutes.')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'What should I try next?' } });
    fireEvent.submit(input.closest('form')!);
    expect(await screen.findByText('You’ve reached today’s message limit. Cache will be ready again tomorrow.')).toBeInTheDocument();
    expect(screen.queryByText(/about 60 minutes/)).not.toBeInTheDocument();
  });

  it('shows download and delete results in account settings, then confirms deletion', async () => {
    const user = userEvent.setup();
    signOut.mockResolvedValue({ error: null });
    vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => {
      if (url === '/api/account/export') return Promise.resolve(new Response(null, { status: 404 }));
      if (url === '/api/account' && options?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 200 }));
      if (url === '/api/product-events') return Promise.resolve(new Response(null, { status: 204 }));
      return Promise.resolve(new Response(JSON.stringify({ memories: [], limit: 12, suggestions: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }));
    getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
    from.mockImplementation((table: string) => {
      if (table === 'child_profiles') return queryResult(savedProfile);
      if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
      return queryResult([]);
    });
    render(<CacheApp />);

    await user.click(await screen.findByRole('button', { name: 'About this guidance' }));
    expect(screen.getByText('Cache is an AI that offers general parenting guidance. It isn’t medical, mental health, or emergency care. If someone may be in danger right now, Cache will pause the chat and point you to urgent help.')).toBeInTheDocument();
    expect(screen.getByText('General parenting guidance, not medical or emergency care.')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Account' }));
    const dialog = await screen.findByRole('dialog', { name: /your cache data/i });
    expect(within(dialog).getByRole('link', { name: 'hello@meetcache.com' })).toHaveAttribute('href', 'mailto:hello@meetcache.com');
    expect(dialog).toHaveTextContent('Questions? Email hello@meetcache.com.');
    await user.click(within(dialog).getByRole('button', { name: /download my data/i }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Downloads aren’t available right now. Please try again in a little while.');

    await user.type(within(dialog).getByLabelText('Type DELETE to confirm'), 'DELETE');
    await user.click(within(dialog).getByRole('button', { name: /delete my account and data/i }));
    expect(await screen.findByRole('heading', { name: 'Your account is deleted.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the home page' })).toHaveAttribute('href', '/');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  describe('saved memory management', () => {
    const savedMemory = (id: string, content: string, memory_type = 'helps') => ({
      id, child_profile_id: 'profile-1', memory_type, content, parent_action: 'accepted',
      created_at: '2026-08-05T12:00:00.000Z', updated_at: '2026-08-05T12:00:00.000Z',
    });
    const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));

    function signedInWith(routes: (url: string, options?: RequestInit) => Promise<Response> | undefined, messages: unknown[] = []) {
      const fetchMock = vi.fn((url: string, options?: RequestInit) => routes(url, options)
        ?? (url === '/api/product-events' ? Promise.resolve(new Response(null, { status: 204 })) : json({ suggestions: [] })));
      vi.stubGlobal('fetch', fetchMock);
      getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
      from.mockImplementation((table: string) => {
        if (table === 'child_profiles') return queryResult(savedProfile);
        if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        if (table === 'messages') return queryResult(messages);
        return queryResult([]);
      });
      return fetchMock;
    }

    it('lets a parent edit and remove a saved memory', async () => {
      const user = userEvent.setup();
      const fetchMock = signedInWith((url, options) => {
        if (url === '/api/memories') return json({ memories: [savedMemory('memory-1', 'A visual timer helps.'), savedMemory('memory-2', 'Loud rooms are hard.', 'trigger')], limit: 12 });
        if (url === '/api/memories/memory-1' && options?.method === 'PATCH') return json({ memory: savedMemory('memory-1', 'A sand timer helps.') });
        if (url === '/api/memories/memory-2' && options?.method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
        return undefined;
      });
      render(<CacheApp />);

      const panel = (await screen.findByRole('heading', { name: 'What Cache remembers' })).closest('section')!;
      expect(within(panel).getByText('2 of 12')).toBeInTheDocument();
      expect(within(panel).getByText('What helps')).toBeInTheDocument();
      expect(within(panel).getByText('Triggers')).toBeInTheDocument();

      await user.click(within(panel).getByRole('button', { name: 'Edit memory: A visual timer helps.' }));
      const editor = within(panel).getByLabelText('Edit saved memory');
      await user.clear(editor);
      await user.type(editor, 'A sand timer helps.');
      await user.click(within(panel).getByRole('button', { name: 'Save changes' }));
      expect(await within(panel).findByText('A sand timer helps.')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith('/api/memories/memory-1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ content: 'A sand timer helps.' }) }));

      await user.click(within(panel).getByRole('button', { name: 'Remove memory: Loud rooms are hard.' }));
      expect(within(panel).getByText('Remove this memory?')).toBeInTheDocument();
      await user.click(within(panel).getByRole('button', { name: 'Remove' }));
      expect(await within(panel).findByText('1 of 12')).toBeInTheDocument();
      expect(within(panel).queryByText('Loud rooms are hard.')).not.toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith('/api/memories/memory-2', expect.objectContaining({ method: 'DELETE' }));
    });

    it('keeps the suggestion and offers a way to make room when the memory limit is reached', async () => {
      const user = userEvent.setup();
      const fullMemories = Array.from({ length: 12 }, (_, index) => savedMemory(`memory-${index}`, `Saved detail ${index}.`));
      const fetchMock = signedInWith((url, options) => {
        if (url === '/api/memories') return json({ memories: fullMemories, limit: 12 });
        if (url.startsWith('/api/memory-suggestions?')) return json({ suggestions: [{ id: 'suggestion-1', assistant_message_id: 'assistant-1', suggested_type: 'trigger', suggested_content: 'Transitions are harder after screen time.', decision: 'pending' }] });
        if (url === '/api/memory-suggestions/suggestion-1' && options?.method === 'PATCH') return json({ error: 'This child already has 12 saved memories. Remove one before saving another.', code: 'memory_limit_reached' }, 409);
        return undefined;
      }, [{ id: 'assistant-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try a visual timer.', created_at: '2026-01-01T00:00:00.000Z' }]);
      render(<CacheApp />);

      const card = (await screen.findByText('Remember this for next time?')).closest('section')!;
      await user.click(within(card).getByRole('button', { name: 'Save note' }));

      expect(await within(card).findByRole('alert')).toHaveTextContent('This child already has 12 saved memories. Remove one before saving another.');
      expect(within(card).getByText('Transitions are harder after screen time.')).toBeInTheDocument();
      await user.click(within(card).getByRole('button', { name: 'Manage saved notes' }));

      const drawer = await screen.findByRole('dialog', { name: "Milo's saved context" });
      expect(within(drawer).getByRole('heading', { name: 'What Cache remembers' })).toHaveFocus();
      expect(within(drawer).getByText('12 of 12')).toBeInTheDocument();
      expect(fetchMock).toHaveBeenCalledWith('/api/product-events', expect.objectContaining({
        body: expect.stringContaining('"eventName":"memory_manager_opened","subjectId":"profile-1"'),
      }));
    });

    it('refreshes saved memories after a suggestion is accepted', async () => {
      const user = userEvent.setup();
      let memories = [savedMemory('memory-1', 'A visual timer helps.')];
      signedInWith((url, options) => {
        if (url === '/api/memories') return json({ memories, limit: 12 });
        if (url.startsWith('/api/memory-suggestions?')) return json({ suggestions: [{ id: 'suggestion-1', assistant_message_id: 'assistant-1', suggested_type: 'trigger', suggested_content: 'Transitions are harder after screen time.', decision: 'pending' }] });
        if (url === '/api/memory-suggestions/suggestion-1' && options?.method === 'PATCH') {
          memories = [...memories, savedMemory('memory-2', 'Transitions are harder after screen time.', 'trigger')];
          return json({ result: { decision: 'accepted' } });
        }
        return undefined;
      }, [{ id: 'assistant-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try a visual timer.', created_at: '2026-01-01T00:00:00.000Z' }]);
      render(<CacheApp />);

      const panel = (await screen.findByRole('heading', { name: 'What Cache remembers' })).closest('section')!;
      expect(await within(panel).findByText('1 of 12')).toBeInTheDocument();
      const card = (await screen.findByText('Remember this for next time?')).closest('section')!;
      await user.click(within(card).getByRole('button', { name: 'Save note' }));

      expect(await within(panel).findByText('2 of 12')).toBeInTheDocument();
      expect(within(panel).getByText('Transitions are harder after screen time.')).toBeInTheDocument();
      expect(screen.queryByText('Remember this for next time?')).not.toBeInTheDocument();
    });
  });

  describe('composer', () => {
    const requestId = 'f8b67515-5e62-4a65-b7c7-69b7d7c1b471';
    const draftKey = 'cache-chat-draft:user-1:profile-1';
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const sentParent = { id: 'parent-1', conversation_id: 'conversation-1', user_id: 'user-1', role: 'parent', content: 'What should I try?', created_at: '2026-01-01T00:00:00.000Z' };
    const sentReply = { id: 'assistant-2', conversation_id: 'conversation-1', user_id: 'user-1', role: 'assistant', content: 'Try one calm step.', created_at: '2026-01-01T00:00:01.000Z' };

    function setUp(chat: () => Promise<Response>, cancel: () => Promise<Response> = () => Promise.resolve(json({ status: 'cancelled' }))) {
      vi.stubGlobal('crypto', { randomUUID: vi.fn(() => requestId) });
      const fetchMock = vi.fn((url: string, options?: RequestInit) => {
        if (url === '/api/chat') {
          // A hanging request still ends when Stop aborts it, like a real fetch.
          return new Promise<Response>((resolve, reject) => {
            options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
            void chat().then(resolve, reject);
          });
        }
        if (url === '/api/chat/cancel') return cancel();
        return Promise.resolve(json({ suggestions: [] }));
      });
      vi.stubGlobal('fetch', fetchMock);
      getSession.mockResolvedValue({ data: { session: { access_token: 'token', user: { id: 'user-1' } } } });
      from.mockImplementation((table: string) => {
        if (table === 'child_profiles') return queryResult(savedProfile);
        if (table === 'conversations') return queryResult({ id: 'conversation-1', child_profile_id: 'profile-1', user_id: 'user-1' });
        return queryResult([]);
      });
      return fetchMock;
    }

    const never = () => new Promise<Response>(() => undefined);

    beforeEach(() => window.localStorage.clear());
    afterEach(() => window.localStorage.clear());

    it('adds a new line instead of sending when Enter is pressed on a touch screen', async () => {
      vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: query === '(pointer: coarse)', addEventListener: vi.fn(), removeEventListener: vi.fn() })));
      const fetchMock = setUp(never);
      render(<CacheApp />);

      const input = await screen.findByLabelText('Message Cache');
      fireEvent.change(input, { target: { value: 'Bedtime again' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(input).toHaveValue('Bedtime again');
      expect(fetchMock).not.toHaveBeenCalledWith('/api/chat', expect.anything());
      expect(screen.queryByText(/Shift\+Enter for a new line/)).not.toBeInTheDocument();
    });

    it('restores an unsent draft and clears saved drafts on sign-out', async () => {
      window.localStorage.setItem(draftKey, 'She cried at drop-off and');
      setUp(never);
      let authListener!: (event: string, nextSession: unknown) => void;
      onAuthStateChange.mockImplementation((callback: typeof authListener) => {
        authListener = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      });
      render(<CacheApp />);

      const input = await screen.findByLabelText('Message Cache');
      await waitFor(() => expect(input).toHaveValue('She cried at drop-off and'));
      fireEvent.change(input, { target: { value: 'She cried at drop-off and wouldn’t let go' } });
      expect(window.localStorage.getItem(draftKey)).toBe('She cried at drop-off and wouldn’t let go');

      act(() => authListener('SIGNED_OUT', null));
      expect(window.localStorage.getItem(draftKey)).toBeNull();
    });

    it('removes the saved draft once the message is sent', async () => {
      window.localStorage.setItem(draftKey, 'What should I try?');
      setUp(() => Promise.resolve(json({ parentMessage: sentParent, message: sentReply })));
      render(<CacheApp />);

      const input = await screen.findByLabelText('Message Cache');
      await waitFor(() => expect(input).toHaveValue('What should I try?'));
      fireEvent.submit(input.closest('form')!);

      expect(await screen.findByText('Try one calm step.')).toBeInTheDocument();
      expect(window.localStorage.getItem(draftKey)).toBeNull();
    });

    it('grows with its text up to 40% of the screen, then scrolls', async () => {
      const scrollHeight = vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockReturnValue(600);
      vi.stubGlobal('innerHeight', 800);
      setUp(never);
      render(<CacheApp />);

      const input = await screen.findByLabelText('Message Cache');
      fireEvent.change(input, { target: { value: 'A long story about bedtime' } });

      expect(input.style.height).toBe('320px');
      expect(input.style.overflowY).toBe('auto');
      scrollHeight.mockRestore();
    });

    it('stops a reply, deletes the message on the server and puts it back in the composer', async () => {
      const fetchMock = setUp(never);
      render(<CacheApp />);
      const input = await screen.findByLabelText('Message Cache');
      fireEvent.change(input, { target: { value: 'What should I try?' } });
      fireEvent.submit(input.closest('form')!);
      expect(await screen.findByText('What should I try?')).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Stop reply' }));

      await waitFor(() => expect(input).toHaveValue('What should I try?'));
      expect(screen.queryByRole('article', { name: 'Your message' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Send message' })).toBeEnabled();
      const cancelCall = fetchMock.mock.calls.find(([url]) => url === '/api/chat/cancel');
      expect(JSON.parse((cancelCall![1] as RequestInit).body as string)).toEqual({ clientRequestId: requestId });
      expect(fetchMock.mock.calls.filter(([url]) => url === '/api/chat')).toHaveLength(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows the reply when Cache had already finished before Stop', async () => {
      setUp(never, () => Promise.resolve(json({ status: 'completed', parentMessage: sentParent, message: sentReply })));
      render(<CacheApp />);
      const input = await screen.findByLabelText('Message Cache');
      fireEvent.change(input, { target: { value: 'What should I try?' } });
      fireEvent.submit(input.closest('form')!);

      fireEvent.click(await screen.findByRole('button', { name: 'Stop reply' }));

      expect(await screen.findByText('Try one calm step.')).toBeInTheDocument();
      expect(input).toHaveValue('');
    });

    it('offers Try again when the server could not stop the reply', async () => {
      setUp(never, () => Promise.resolve(json({ error: 'Cache couldn’t stop that reply.' }, 500)));
      render(<CacheApp />);
      const input = await screen.findByLabelText('Message Cache');
      fireEvent.change(input, { target: { value: 'What should I try?' } });
      fireEvent.submit(input.closest('form')!);

      fireEvent.click(await screen.findByRole('button', { name: 'Stop reply' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Cache couldn’t stop that reply. Tap Try again to see it.');
      expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });
  });
});
