import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { readApiError } from '../lib/apiError';
import { formatChildAge } from '../lib/childAge';

// Founder-only dashboard. Every number here comes from /api/admin/*, which checks
// ADMIN_EMAILS on the server. It shows counts and dates, never what parents wrote.

export type AdminFunnel = Record<string, number | undefined>;

export type AdminWaitlistRow = {
  email: string;
  joined_at: string;
  source: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  use_case_signal: string | null;
  partner_signal: string | null;
  access_granted_at: string | null;
  invite_sent_at: string | null;
  has_account: boolean;
  is_internal: boolean;
};

type FamilyMember = {
  email: string;
  role: 'owner' | 'partner';
  joined_at: string;
  last_sign_in_at: string | null;
  parent_messages: number;
  last_message_at: string | null;
  active_days: number;
  messages_today: number;
};

export type AdminFamily = {
  email: string;
  is_internal: boolean;
  waitlist: { joined_at: string; source: string | null; utm_source: string | null; access_granted_at: string | null; invite_sent_at: string | null } | null;
  account: { created_at: string; signed_in_at: string | null; last_sign_in_at: string | null } | null;
  household: {
    created_at: string;
    members: FamilyMember[];
    open_invite: { email: string; created_at: string; expires_at: string } | null;
    children: { nickname: string; birth_month: number; birth_year: number; created_at: string; saved_memories: number }[];
    care_guides: number;
  } | null;
};

type UsageDay = { day: string; parent_messages: number; active_parents: number; failed_replies: number; median_reply_seconds: number | null; p90_reply_seconds: number | null };

export type AdminUsage = {
  days: number;
  daily_cap: number;
  include_internal: boolean;
  per_day: UsageDay[];
  totals: { parent_messages: number; active_parents: number; failed_replies: number; median_reply_seconds: number | null; p90_reply_seconds: number | null };
  near_cap_today: { email: string; messages_today: number }[];
};

type Tab = 'waitlist' | 'funnel' | 'families' | 'usage';

const tabs: { id: Tab; label: string }[] = [
  { id: 'waitlist', label: 'Waitlist' },
  { id: 'funnel', label: 'Funnel' },
  { id: 'families', label: 'Families' },
  { id: 'usage', label: 'Chat usage' },
];

// The main path, in order. Each step shows its share of the step above it.
export const funnelSteps: { key: string; label: string }[] = [
  { key: 'waitlist_signups', label: 'Joined the waitlist' },
  { key: 'approved', label: 'Approved' },
  { key: 'invited', label: 'Invite email sent' },
  { key: 'signed_in', label: 'Signed in' },
  { key: 'created_profile', label: 'Created a child profile' },
  { key: 'sent_first_message', label: 'Sent a first message' },
  { key: 'returned_another_day', label: 'Came back another day' },
  { key: 'saved_a_memory', label: 'Saved a memory' },
  { key: 'got_a_reply_using_memory', label: 'Got a reply that used a memory' },
];

const sideCounts: { key: string; label: string }[] = [
  { key: 'answered_use_case', label: 'Answered the use-case question' },
  { key: 'started_a_family', label: 'Started a family' },
  { key: 'invited_partner', label: 'Invited a partner' },
  { key: 'partner_joined', label: 'Partner joined' },
  { key: 'accounts_without_waitlist_or_invite', label: 'Accounts with no waitlist row or invite' },
  { key: 'excluded_internal', label: 'Your test accounts (left out)' },
];

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const dateTimeFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function formatDate(value: string | null | undefined, withTime = false) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : (withTime ? dateTimeFormat : dateFormat).format(date);
}

function formatDay(day: string) {
  // per_day rows are UTC calendar days; format them without shifting into local time.
  const [year, month, date] = day.split('-').map(Number);
  return dateFormat.format(new Date(year, month - 1, date));
}

export function waitlistSourceLabel(row: Pick<AdminWaitlistRow, 'utm_source' | 'source'>) {
  return row.utm_source || row.source || 'direct';
}

function percent(part: number | undefined, whole: number | undefined) {
  if (!whole || part === undefined) return null;
  return `${Math.round((part / whole) * 100)}%`;
}

interface AdminDashboardProps {
  accessToken: string;
  onNotAdmin?: () => void;
}

export default function AdminDashboard({ accessToken, onNotAdmin }: AdminDashboardProps) {
  const [tab, setTab] = useState<Tab>('waitlist');
  const [overview, setOverview] = useState<{ funnel: AdminFunnel; waitlist: AdminWaitlistRow[] } | null>(null);
  const [overviewError, setOverviewError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const authFetch = useCallback((url: string, init: RequestInit = {}) => fetch(url, {
    ...init,
    headers: { ...(init.headers ?? {}), Authorization: `Bearer ${accessToken}` },
  }), [accessToken]);

  const loadOverview = useCallback(async () => {
    setRefreshing(true);
    setOverviewError('');
    try {
      const response = await authFetch('/api/admin/overview');
      if (response.status === 404) { onNotAdmin?.(); return; }
      if (!response.ok) throw new Error((await readApiError(response, 'The admin data could not be loaded.')).message);
      const body = await response.json() as { funnel: AdminFunnel; waitlist: AdminWaitlistRow[] };
      setOverview({ funnel: body.funnel ?? {}, waitlist: body.waitlist ?? [] });
    } catch (error) {
      setOverviewError(error instanceof Error ? error.message : 'The admin data could not be loaded.');
    } finally {
      setRefreshing(false);
    }
  }, [authFetch, onNotAdmin]);

  useEffect(() => { void loadOverview(); }, [loadOverview]);

  const pendingCount = overview?.waitlist.filter((row) => !row.access_granted_at && !row.is_internal).length ?? 0;

  return (
    <main className="app-shell px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="app-eyebrow">Cache admin</p>
            <h1 className="mt-2 font-serif text-4xl">How Cache is doing</h1>
          </div>
          <button type="button" className="app-button-small-secondary" onClick={() => void loadOverview()} disabled={refreshing}>
            <RefreshCw className={`size-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </button>
        </header>

        <nav className="mt-6 flex flex-wrap gap-2 border-b border-ink/10" aria-label="Admin sections">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-current={tab === item.id ? 'page' : undefined}
              onClick={() => setTab(item.id)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold transition ${tab === item.id ? 'border-terracotta text-ink' : 'border-transparent text-ink/55 hover:text-ink'}`}
            >
              {item.label}
              {item.id === 'waitlist' && pendingCount > 0 && <span className="ml-2 rounded-full bg-terracotta px-2 py-0.5 text-[11px] text-white">{pendingCount}</span>}
            </button>
          ))}
        </nav>

        {overviewError && <p role="alert" className="app-notice-error mt-6">{overviewError}</p>}

        <div className="mt-6">
          {tab === 'waitlist' && (overview
            ? <WaitlistPanel rows={overview.waitlist} authFetch={authFetch} onGranted={loadOverview} />
            : !overviewError && <Loading />)}
          {tab === 'funnel' && (overview
            ? <FunnelPanel funnel={overview.funnel} waitlist={overview.waitlist} />
            : !overviewError && <Loading />)}
          {tab === 'families' && <FamilyPanel authFetch={authFetch} />}
          {tab === 'usage' && <UsagePanel authFetch={authFetch} />}
        </div>

        <p className="mt-10 text-xs text-ink/45">Counts and dates only. Parents' chats and memories are never shown here.</p>
      </div>
    </main>
  );
}

function Loading() {
  return <div className="grid place-items-center py-16"><Loader2 className="size-6 animate-spin text-terracotta" aria-label="Loading" /></div>;
}

type AuthFetch = (url: string, init?: RequestInit) => Promise<Response>;

type WaitlistFilter = 'pending' | 'approved' | 'all';

function WaitlistPanel({ rows, authFetch, onGranted }: { rows: AdminWaitlistRow[]; authFetch: AuthFetch; onGranted: () => Promise<void> }) {
  const [filter, setFilter] = useState<WaitlistFilter>('pending');
  const [showInternal, setShowInternal] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [granting, setGranting] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const visible = rows.filter((row) => (showInternal || !row.is_internal)
    && (filter === 'all' || (filter === 'pending' ? !row.access_granted_at : !!row.access_granted_at)));

  async function grant(email: string) {
    setGranting(email);
    setNotice(null);
    try {
      const response = await authFetch('/api/admin/waitlist/grant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error((await readApiError(response, 'Access could not be granted.')).message);
      const { status } = await response.json() as { status: string };
      setNotice({ kind: 'ok', text: status === 'already_granted' ? `${email} already had access.` : `${email} is approved. The invite email is on its way.` });
      await onGranted();
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Access could not be granted.' });
    } finally {
      setGranting(null);
      setConfirming(null);
    }
  }

  return (
    <section aria-label="Waitlist">
      <div className="flex flex-wrap items-center gap-2">
        {(['pending', 'approved', 'all'] as const).map((value) => (
          <button key={value} type="button" onClick={() => setFilter(value)} aria-pressed={filter === value}
            className={filter === value ? 'app-button-small' : 'app-button-small-secondary'}>
            {value === 'pending' ? 'Waiting' : value === 'approved' ? 'Approved' : 'Everyone'}
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink/60">
          <input type="checkbox" checked={showInternal} onChange={(event) => setShowInternal(event.target.checked)} /> Show my test accounts
        </label>
      </div>

      {notice && <p role="status" className={`mt-4 ${notice.kind === 'error' ? 'app-notice-error' : 'rounded-xl border border-sage/20 bg-mist p-3 text-xs text-moss'}`}>{notice.text}</p>}

      {visible.length === 0
        ? <p className="mt-8 text-sm text-ink/55">{filter === 'pending' ? 'Nobody is waiting for approval.' : 'No one here yet.'}</p>
        : (
          <div className="mt-4 overflow-x-auto rounded-2xl border border-ink/10 bg-white">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-ink/10 text-xs uppercase tracking-wide text-ink/50">
                <tr><th className="px-4 py-3 font-semibold">Email</th><th className="px-4 py-3 font-semibold">Joined</th><th className="px-4 py-3 font-semibold">Source</th><th className="px-4 py-3 font-semibold">Status</th><th className="px-4 py-3" /></tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr key={row.email} className="border-b border-ink/5 last:border-0 align-top">
                    <td className="px-4 py-3">
                      <span className="font-medium">{row.email}</span>
                      {row.is_internal && <span className="ml-2 rounded bg-linen px-1.5 py-0.5 text-[10px] font-semibold uppercase text-ink/60">test</span>}
                      {row.use_case_signal && <p className="mt-1 text-xs text-ink/55">Use case: {row.use_case_signal}</p>}
                      {row.partner_signal && <p className="text-xs text-ink/55">Partner: {row.partner_signal}</p>}
                    </td>
                    <td className="px-4 py-3 text-ink/70">{formatDate(row.joined_at)}</td>
                    <td className="px-4 py-3 text-ink/70">{waitlistSourceLabel(row)}{row.utm_campaign ? <span className="block text-xs text-ink/45">{row.utm_campaign}</span> : null}</td>
                    <td className="px-4 py-3 text-ink/70">
                      {!row.access_granted_at ? 'Waiting'
                        : row.has_account ? 'Has an account'
                        : row.invite_sent_at ? `Invited ${formatDate(row.invite_sent_at)}`
                        : `Approved ${formatDate(row.access_granted_at)}`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!row.access_granted_at && (confirming === row.email
                        ? (
                          <span className="inline-flex gap-2">
                            <button type="button" className="app-button-small" disabled={granting === row.email} onClick={() => void grant(row.email)}>
                              {granting === row.email ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null} Send invite
                            </button>
                            <button type="button" className="app-button-small-secondary" disabled={granting === row.email} onClick={() => setConfirming(null)}>Cancel</button>
                          </span>
                        )
                        : <button type="button" className="app-button-small" onClick={() => setConfirming(row.email)}>Grant access</button>)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <p className="mt-3 text-xs text-ink/45">Granting access emails the invite right away. It can't be unsent.</p>
    </section>
  );
}

function FunnelPanel({ funnel, waitlist }: { funnel: AdminFunnel; waitlist: AdminWaitlistRow[] }) {
  const sources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of waitlist) {
      if (row.is_internal) continue;
      const label = waitlistSourceLabel(row);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [waitlist]);
  const top = funnel.waitlist_signups ?? 0;

  return (
    <section aria-label="Funnel" className="grid gap-6 md:grid-cols-[2fr_1fr]">
      <div className="app-card !p-5">
        <h2 className="font-serif text-2xl">The path to a regular</h2>
        <ol className="mt-4 space-y-3">
          {funnelSteps.map((step, index) => {
            const value = funnel[step.key] ?? 0;
            const previous = index > 0 ? funnel[funnelSteps[index - 1].key] : undefined;
            const width = top > 0 ? Math.max((value / top) * 100, value > 0 ? 2 : 0) : 0;
            return (
              <li key={step.key}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>{step.label}</span>
                  <span className="tabular-nums"><strong>{value}</strong>{index > 0 && percent(value, previous) && <span className="ml-2 text-xs text-ink/45">{percent(value, previous)} of above</span>}</span>
                </div>
                <div className="mt-1 h-2 rounded-full bg-linen"><div className="h-2 rounded-full bg-terracotta" style={{ width: `${width}%` }} /></div>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="space-y-6">
        <div className="app-card !p-5">
          <h2 className="font-serif text-xl">Also</h2>
          <dl className="mt-3 space-y-2 text-sm">
            {sideCounts.map((item) => (
              <div key={item.key} className="flex justify-between gap-3"><dt className="text-ink/70">{item.label}</dt><dd className="tabular-nums font-semibold">{funnel[item.key] ?? 0}</dd></div>
            ))}
          </dl>
        </div>
        <div className="app-card !p-5">
          <h2 className="font-serif text-xl">Where signups came from</h2>
          {sources.length === 0
            ? <p className="mt-3 text-sm text-ink/55">No real signups yet.</p>
            : (
              <dl className="mt-3 space-y-2 text-sm">
                {sources.map(([label, count]) => (
                  <div key={label} className="flex justify-between gap-3"><dt className="text-ink/70">{label}</dt><dd className="tabular-nums font-semibold">{count}</dd></div>
                ))}
              </dl>
            )}
        </div>
      </div>
    </section>
  );
}

function FamilyPanel({ authFetch }: { authFetch: AuthFetch }) {
  const [email, setEmail] = useState('');
  const [family, setFamily] = useState<AdminFamily | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function search(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError('');
    setFamily(null);
    try {
      const response = await authFetch(`/api/admin/family?email=${encodeURIComponent(email.trim())}`);
      if (!response.ok) throw new Error((await readApiError(response, 'That family could not be loaded.')).message);
      setFamily((await response.json() as { family: AdminFamily }).family);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : 'That family could not be loaded.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section aria-label="Family lookup">
      <form onSubmit={search} className="flex max-w-xl gap-2">
        <label htmlFor="admin-family-email" className="sr-only">Parent email</label>
        <input id="admin-family-email" type="email" required className="app-input" placeholder="Either parent's email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <button type="submit" className="app-button shrink-0" disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />} Look up
        </button>
      </form>
      <p className="mt-2 text-xs text-ink/45">Each lookup is logged.</p>
      {error && <p role="alert" className="app-notice-error mt-4">{error}</p>}
      {family && <FamilyCard family={family} />}
    </section>
  );
}

function FamilyCard({ family }: { family: AdminFamily }) {
  const { waitlist, account, household } = family;
  return (
    <div className="mt-6 grid gap-6 md:grid-cols-2">
      <div className="app-card !p-5">
        <h2 className="font-serif text-xl">{family.email}{family.is_internal && <span className="ml-2 align-middle rounded bg-linen px-1.5 py-0.5 font-sans text-[10px] font-semibold uppercase text-ink/60">test</span>}</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <Row label="Joined waitlist" value={waitlist ? `${formatDate(waitlist.joined_at)} · ${waitlistSourceLabel(waitlist)}` : 'Not on the waitlist'} />
          <Row label="Approved" value={waitlist?.access_granted_at ? formatDate(waitlist.access_granted_at) : '—'} />
          <Row label="Invite sent" value={formatDate(waitlist?.invite_sent_at)} />
          <Row label="Account" value={account ? `Created ${formatDate(account.created_at)}` : 'No account yet'} />
          <Row label="Last sign-in" value={formatDate(account?.last_sign_in_at, true)} />
        </dl>
      </div>
      <div className="app-card !p-5">
        <h2 className="font-serif text-xl">Family</h2>
        {!household
          ? <p className="mt-3 text-sm text-ink/55">Not part of a family yet.</p>
          : (
            <div className="mt-3 space-y-4 text-sm">
              <div>
                <p className="app-eyebrow">Children</p>
                {household.children.length === 0
                  ? <p className="mt-1 text-ink/55">No child profile yet.</p>
                  : household.children.map((child) => (
                    <p key={`${child.nickname}-${child.created_at}`} className="mt-1">{child.nickname}, {formatChildAge(child.birth_month, child.birth_year)} · {child.saved_memories} saved {child.saved_memories === 1 ? 'memory' : 'memories'}</p>
                  ))}
              </div>
              <div>
                <p className="app-eyebrow">Parents</p>
                {household.members.map((member) => (
                  <div key={member.email} className="mt-2 rounded-xl bg-cream p-3">
                    <p className="font-medium">{member.email} <span className="text-xs font-normal text-ink/50">{member.role === 'owner' ? 'started the family' : 'partner'}</span></p>
                    <p className="mt-1 text-xs text-ink/60">{member.parent_messages} messages over {member.active_days} {member.active_days === 1 ? 'day' : 'days'} · last {formatDate(member.last_message_at, true)} · {member.messages_today} today</p>
                  </div>
                ))}
                {household.open_invite && <p className="mt-2 text-xs text-ink/60">Open partner invite to {household.open_invite.email}, expires {formatDate(household.open_invite.expires_at)}</p>}
              </div>
              <p className="text-xs text-ink/60">{household.care_guides} care {household.care_guides === 1 ? 'guide' : 'guides'} · family started {formatDate(household.created_at)}</p>
            </div>
          )}
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return <div className="flex justify-between gap-3"><dt className="text-ink/60">{label}</dt><dd className="text-right">{value}</dd></div>;
}

function UsagePanel({ authFetch }: { authFetch: AuthFetch }) {
  const [days, setDays] = useState(14);
  const [includeInternal, setIncludeInternal] = useState(false);
  const [usage, setUsage] = useState<AdminUsage | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    setUsage(null);
    authFetch(`/api/admin/usage?days=${days}&includeInternal=${includeInternal}`)
      .then(async (response) => {
        if (!response.ok) throw new Error((await readApiError(response, 'Chat usage could not be loaded.')).message);
        const body = await response.json() as { usage: AdminUsage };
        if (!cancelled) setUsage(body.usage);
      })
      .catch((loadError) => { if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Chat usage could not be loaded.'); });
    return () => { cancelled = true; };
  }, [authFetch, days, includeInternal]);

  const busiest = Math.max(1, ...(usage?.per_day.map((day) => day.parent_messages) ?? [0]));

  return (
    <section aria-label="Chat usage">
      <div className="flex flex-wrap items-center gap-2">
        {[7, 14, 30].map((value) => (
          <button key={value} type="button" aria-pressed={days === value} onClick={() => setDays(value)} className={days === value ? 'app-button-small' : 'app-button-small-secondary'}>{value} days</button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-ink/60">
          <input type="checkbox" checked={includeInternal} onChange={(event) => setIncludeInternal(event.target.checked)} /> Include my test accounts
        </label>
      </div>
      {error && <p role="alert" className="app-notice-error mt-4">{error}</p>}
      {!usage && !error && <Loading />}
      {usage && (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Parent messages" value={String(usage.totals.parent_messages)} />
            <Stat label="Parents who chatted" value={String(usage.totals.active_parents)} />
            <Stat label="Reply time, median" value={usage.totals.median_reply_seconds === null ? '—' : `${usage.totals.median_reply_seconds}s`} hint={usage.totals.p90_reply_seconds === null ? undefined : `90% under ${usage.totals.p90_reply_seconds}s`} />
            <Stat label="Failed replies" value={String(usage.totals.failed_replies)} />
          </dl>

          <div className="mt-6 overflow-x-auto rounded-2xl border border-ink/10 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="border-b border-ink/10 text-xs uppercase tracking-wide text-ink/50">
                <tr><th className="px-4 py-3 font-semibold">Day (UTC)</th><th className="px-4 py-3 font-semibold">Messages</th><th className="px-4 py-3 font-semibold">Parents</th><th className="px-4 py-3 font-semibold">Median reply</th><th className="px-4 py-3 font-semibold">Failed</th></tr>
              </thead>
              <tbody>
                {usage.per_day.map((day) => (
                  <tr key={day.day} className="border-b border-ink/5 last:border-0">
                    <td className="px-4 py-2 text-ink/70">{formatDay(day.day)}</td>
                    <td className="px-4 py-2">
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums w-8">{day.parent_messages}</span>
                        <span className="h-1.5 flex-1 rounded-full bg-linen"><span className="block h-1.5 rounded-full bg-sage" style={{ width: `${(day.parent_messages / busiest) * 100}%` }} /></span>
                      </span>
                    </td>
                    <td className="px-4 py-2 tabular-nums">{day.active_parents}</td>
                    <td className="px-4 py-2 tabular-nums">{day.median_reply_seconds === null ? '—' : `${day.median_reply_seconds}s`}</td>
                    <td className={`px-4 py-2 tabular-nums ${day.failed_replies > 0 ? 'font-semibold text-clay' : ''}`}>{day.failed_replies}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-6 app-card !p-5">
            <h2 className="font-serif text-xl">Near today's cap ({usage.daily_cap} messages)</h2>
            {usage.near_cap_today.length === 0
              ? <p className="mt-2 text-sm text-ink/55">Nobody is close to the daily cap today.</p>
              : (
                <ul className="mt-2 space-y-1 text-sm">
                  {usage.near_cap_today.map((row) => <li key={row.email} className="flex justify-between gap-3"><span>{row.email}</span><span className="tabular-nums">{row.messages_today} / {usage.daily_cap}</span></li>)}
                </ul>
              )}
          </div>
        </>
      )}
    </section>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-2xl border border-ink/10 bg-white p-4">
      <dt className="text-xs text-ink/55">{label}</dt>
      <dd className="mt-1 font-serif text-3xl tabular-nums">{value}</dd>
      {hint && <dd className="mt-1 text-xs text-ink/45">{hint}</dd>}
    </div>
  );
}
