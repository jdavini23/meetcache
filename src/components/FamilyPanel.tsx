import { FormEvent, useState } from 'react';
import { Check, Copy, Loader2, UserPlus, Users } from 'lucide-react';
import type { Household } from '../lib/types';

export interface InviteResult {
  error?: string;
  inviteUrl?: string;
  emailSent?: boolean;
}

export interface FamilyPanelProps {
  instance: 'desktop' | 'mobile';
  nickname: string;
  household: Household | null;
  loading: boolean;
  error: string;
  onInvite: (email: string) => Promise<InviteResult>;
  onCancelInvite: () => Promise<string | null>;
  onRemove: (memberId: string) => Promise<string | null>;
  onRetry: () => void;
}

function formatExpiry(expiresAt: string) {
  const date = new Date(expiresAt);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

// Shows who shares this child's profile and memories, and lets a parent invite or remove their partner.
export default function FamilyPanel({ instance, nickname, household, loading, error, onInvite, onCancelInvite, onRemove, onRetry }: FamilyPanelProps) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [created, setCreated] = useState<{ inviteUrl: string; emailSent: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);

  const partner = household?.members.find((member) => !member.is_me) ?? null;
  const invite = household?.invite ?? null;
  const titleId = `${instance}-family-title`;

  const sendInvite = async (event: FormEvent) => {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setActionError('');
    const result = await onInvite(email.trim());
    setBusy(false);
    if (result.error) {
      setActionError(result.error);
      return;
    }
    setEmail('');
    setCopied(false);
    if (result.inviteUrl) setCreated({ inviteUrl: result.inviteUrl, emailSent: result.emailSent ?? false });
  };

  const cancelInvite = async () => {
    setBusy(true);
    setActionError('');
    const nextError = await onCancelInvite();
    setBusy(false);
    if (nextError) setActionError(nextError);
    else setCreated(null);
  };

  const removePartner = async () => {
    if (!partner) return;
    setBusy(true);
    setActionError('');
    const nextError = await onRemove(partner.id);
    setBusy(false);
    if (nextError) setActionError(nextError);
    else setConfirmingRemove(false);
  };

  const copyLink = async () => {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.inviteUrl);
      setCopied(true);
    } catch {
      setActionError('Copy the link from the box above.');
    }
  };

  return <section className="mt-7 border-t border-ink/10 pt-6" aria-labelledby={titleId}>
    <h3 id={titleId} className="flex items-center gap-2 font-serif text-xl"><Users className="size-4 text-sage" aria-hidden="true" />Parenting together</h3>
    {loading && <p className="mt-3 flex items-center gap-2 text-xs text-ink/60" role="status"><Loader2 className="size-3.5 animate-spin" />Loading your family…</p>}
    {!loading && error && <div className="mt-3 rounded-xl border border-red-700/15 bg-red-50 p-3 text-xs text-red-800" role="alert"><p>{error}</p><button type="button" onClick={onRetry} className="mt-2 font-semibold underline underline-offset-2">Try again</button></div>}
    {!loading && !error && partner && <div className="mt-3 text-sm">
      <p className="leading-relaxed text-ink/70">You share {nickname}’s profile and saved memories with <span className="font-semibold text-ink">{partner.email ?? 'your partner'}</span>. Your chats stay private to each of you.</p>
      {confirmingRemove ? <div className="mt-3 rounded-xl border border-red-700/15 bg-red-50/60 p-3">
        <p className="text-xs font-semibold text-red-800">Remove {partner.email ?? 'your partner'}?</p>
        <p className="mt-1 text-xs leading-relaxed text-ink/70">They’ll lose access to {nickname}’s profile and memories, and their chat with Cache about {nickname} is deleted. Memories they saved stay with you.</p>
        <div className="mt-3 flex gap-2"><button type="button" disabled={busy} onClick={() => void removePartner()} className="rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50">{busy ? 'Removing…' : 'Remove'}</button><button type="button" disabled={busy} onClick={() => setConfirmingRemove(false)} className="memory-suggestion-secondary">Cancel</button></div>
      </div> : <button type="button" onClick={() => setConfirmingRemove(true)} className="mt-2 text-xs font-semibold text-ink/55 hover:text-red-800">Remove from family</button>}
    </div>}
    {!loading && !error && !partner && invite && <div className="mt-3 text-sm">
      <p className="leading-relaxed text-ink/70">{created && !created.emailSent ? 'The email didn’t send, so share this link with ' : 'Invite sent to '}<span className="font-semibold text-ink">{invite.email}</span>{created && !created.emailSent ? '.' : `. It expires ${formatExpiry(invite.expires_at)}.`}</p>
      {created && <div className="mt-3">
        <label className="sr-only" htmlFor={`${instance}-invite-link`}>Invite link</label>
        <input id={`${instance}-invite-link`} readOnly value={created.inviteUrl} onFocus={(event) => event.target.select()} className="app-input text-xs" />
        <button type="button" onClick={() => void copyLink()} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-sage hover:text-ink">{copied ? <><Check className="size-3.5" />Copied</> : <><Copy className="size-3.5" />Copy link to text it</>}</button>
      </div>}
      <button type="button" disabled={busy} onClick={() => void cancelInvite()} className="mt-2 block text-xs font-semibold text-ink/55 hover:text-ink disabled:opacity-50">{busy ? 'Cancelling…' : 'Cancel invite'}</button>
    </div>}
    {!loading && !error && !partner && !invite && <form onSubmit={sendInvite} className="mt-3">
      <p className="text-sm leading-relaxed text-ink/70">Invite your partner so you both see {nickname}’s profile and what Cache remembers. Your chats stay private.</p>
      <label className="mt-3 block text-xs font-semibold text-ink" htmlFor={`${instance}-partner-email`}>Partner’s email</label>
      <input id={`${instance}-partner-email`} type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="app-input mt-1" placeholder="partner@example.com" autoComplete="off" required />
      <button type="submit" disabled={busy || !email.trim()} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-sage px-3 py-2 text-xs font-semibold text-white transition hover:bg-ink disabled:opacity-50">{busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}{busy ? 'Sending…' : 'Send invite'}</button>
    </form>}
    {actionError && <p className="mt-2 text-xs font-medium text-red-700" role="alert">{actionError}</p>}
  </section>;
}
