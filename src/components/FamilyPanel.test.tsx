import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FamilyPanel, { type FamilyPanelProps } from './FamilyPanel';

const me = { id: 'user-1', role: 'owner' as const, is_me: true, email: 'joe@example.com', joined_at: '2026-12-01T00:00:00.000Z' };
const partner = { id: 'user-2', role: 'partner' as const, is_me: false, email: 'sam@example.com', joined_at: '2026-12-02T00:00:00.000Z' };

function renderPanel(props: Partial<FamilyPanelProps> = {}) {
  const handlers = {
    onInvite: vi.fn().mockResolvedValue({ inviteUrl: 'https://cache.test/app?invite=abc', emailSent: true }),
    onCancelInvite: vi.fn().mockResolvedValue(null),
    onRemove: vi.fn().mockResolvedValue(null),
    onRetry: vi.fn(),
  };
  const view = render(<FamilyPanel instance="desktop" nickname="Milo" household={{ members: [me], invite: null }} loading={false} error="" {...handlers} {...props} />);
  return { ...handlers, ...view };
}

describe('FamilyPanel', () => {
  it('invites a partner by email', async () => {
    const user = userEvent.setup();
    const { onInvite } = renderPanel();

    await user.type(screen.getByLabelText('Partner’s email'), 'sam@example.com');
    await user.click(screen.getByRole('button', { name: /send invite/i }));

    expect(onInvite).toHaveBeenCalledWith('sam@example.com');
  });

  it('offers the link to text when the invite email did not send', async () => {
    const user = userEvent.setup();
    const onInvite = vi.fn().mockResolvedValue({ inviteUrl: 'https://cache.test/app?invite=abc', emailSent: false });
    const { rerender } = renderPanel({ onInvite });

    await user.type(screen.getByLabelText('Partner’s email'), 'sam@example.com');
    await user.click(screen.getByRole('button', { name: /send invite/i }));
    rerender(<FamilyPanel instance="desktop" nickname="Milo" household={{ members: [me], invite: { email: 'sam@example.com', expires_at: '2026-12-14T00:00:00.000Z' } }} loading={false} error="" onInvite={onInvite} onCancelInvite={vi.fn()} onRemove={vi.fn()} onRetry={vi.fn()} />);

    expect(screen.getByText(/the email didn’t send/i)).toBeInTheDocument();
    expect(screen.getByLabelText('Invite link')).toHaveValue('https://cache.test/app?invite=abc');
  });

  it('shows an open invite and lets the parent cancel it', async () => {
    const user = userEvent.setup();
    const { onCancelInvite } = renderPanel({ household: { members: [me], invite: { email: 'sam@example.com', expires_at: '2026-12-14T00:00:00.000Z' } } });

    expect(screen.getByText('sam@example.com')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /cancel invite/i }));

    expect(onCancelInvite).toHaveBeenCalled();
  });

  it('confirms before removing a partner', async () => {
    const user = userEvent.setup();
    const { onRemove } = renderPanel({ household: { members: [me, partner], invite: null } });

    expect(screen.getByText(/you share milo’s profile and saved memories with/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /remove from family/i }));
    expect(screen.getByText(/their chat with cache about milo is deleted/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^remove$/i }));

    expect(onRemove).toHaveBeenCalledWith('user-2');
  });

  it('shows the server error when an invite fails', async () => {
    const user = userEvent.setup();
    renderPanel({ onInvite: vi.fn().mockResolvedValue({ error: 'Your family already has two parents.' }) });

    await user.type(screen.getByLabelText('Partner’s email'), 'sam@example.com');
    await user.click(screen.getByRole('button', { name: /send invite/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your family already has two parents.');
  });
});
