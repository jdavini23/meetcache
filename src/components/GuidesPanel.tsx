import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Loader2, Plus } from 'lucide-react';
import type { ChildMemory, ChildProfile } from '../lib/types';
import { guideStatus, type CareGuide } from '../lib/guides';
import GuideBuilder, { type GuideSaveInput, type GuideSaveResult } from './GuideBuilder';
import GuideLinkShare from './GuideLinkShare';

export interface GuidesPanelProps {
  instance: 'desktop' | 'mobile';
  accessToken: string;
  profile: ChildProfile;
  memories: ChildMemory[];
}

function shortDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function statusLine(guide: CareGuide) {
  const status = guideStatus(guide);
  if (status === 'off') return 'Turned off';
  if (status === 'expired') return 'Expired';
  return guide.expires_at ? `Works until ${shortDate(guide.expires_at)}` : 'Works until you turn it off';
}

function opensLine(guide: CareGuide) {
  if (!guide.open_count || !guide.last_opened_at) return 'Not opened yet';
  return `Opened ${guide.open_count} time${guide.open_count === 1 ? '' : 's'}, last ${shortDate(guide.last_opened_at)}`;
}

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === 'string' ? body.error : fallback;
}

// The parent's list of care guides shared with grandparents, sitters and teachers.
export default function GuidesPanel({ instance, accessToken, profile, memories }: GuidesPanelProps) {
  const [guides, setGuides] = useState<CareGuide[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<CareGuide | 'new' | null>(null);
  const [confirming, setConfirming] = useState<{ id: string; action: 'off' | 'link' } | null>(null);
  const [newLink, setNewLink] = useState<{ id: string; url: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const titleId = `${instance}-guides-title`;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/guides', { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error(await readError(response, 'Cache could not load your guides right now.'));
      const body = await response.json();
      setGuides(Array.isArray(body?.guides) ? body.guides : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Cache could not load your guides right now.');
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => { void load(); }, [load]);

  const save = async (input: GuideSaveInput): Promise<GuideSaveResult> => {
    const existing = editing && editing !== 'new' ? editing : null;
    try {
      const response = await fetch(existing ? `/api/guides/${existing.id}` : '/api/guides', {
        method: existing ? 'PATCH' : 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!response.ok) return { error: await readError(response, 'Cache could not save the guide right now.') };
      const body = await response.json();
      if (body?.guide) {
        setGuides((current) => existing
          ? current.map((guide) => guide.id === existing.id ? body.guide : guide)
          : [body.guide, ...current]);
      }
      return { guideUrl: typeof body?.guideUrl === 'string' ? body.guideUrl : undefined };
    } catch {
      return { error: 'Cache could not save the guide. Check your connection and try again.' };
    }
  };

  const turnOff = async (guide: CareGuide) => {
    setBusyId(guide.id);
    setActionError('');
    try {
      const response = await fetch(`/api/guides/${guide.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revoked: true }),
      });
      if (!response.ok) throw new Error(await readError(response, 'Cache could not turn off the guide right now.'));
      const body = await response.json();
      setGuides((current) => current.map((item) => item.id === guide.id ? body.guide ?? { ...item, revoked_at: new Date().toISOString() } : item));
      setConfirming(null);
      if (newLink?.id === guide.id) setNewLink(null);
    } catch (turnOffError) {
      setActionError(turnOffError instanceof Error ? turnOffError.message : 'Cache could not turn off the guide right now.');
    } finally {
      setBusyId(null);
    }
  };

  const makeNewLink = async (guide: CareGuide) => {
    setBusyId(guide.id);
    setActionError('');
    try {
      const response = await fetch(`/api/guides/${guide.id}/link`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error(await readError(response, 'Cache could not make a new link right now.'));
      const body = await response.json();
      if (body?.guide) setGuides((current) => current.map((item) => item.id === guide.id ? body.guide : item));
      if (typeof body?.guideUrl === 'string') setNewLink({ id: guide.id, url: body.guideUrl });
      setConfirming(null);
    } catch (linkError) {
      setActionError(linkError instanceof Error ? linkError.message : 'Cache could not make a new link right now.');
    } finally {
      setBusyId(null);
    }
  };

  return <section className="mt-7 border-t border-ink/10 pt-6" aria-labelledby={titleId}>
    <h3 id={titleId} className="flex items-center gap-2 font-serif text-xl"><BookOpen className="size-4 text-sage" aria-hidden="true" />Care guides</h3>
    <p className="mt-2 text-sm leading-relaxed text-ink/70">Send a grandparent or sitter a one-page guide to {profile.nickname}. You pick every line; they don’t need an account.</p>
    <button type="button" onClick={() => setEditing('new')} className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-sage px-3 py-2 text-xs font-semibold text-white transition hover:bg-ink"><Plus className="size-3.5" />Share a guide</button>

    {loading && <p className="mt-3 flex items-center gap-2 text-xs text-ink/60" role="status"><Loader2 className="size-3.5 animate-spin" />Loading your guides…</p>}
    {!loading && error && <div className="mt-3 rounded-xl border border-red-700/15 bg-red-50 p-3 text-xs text-red-800" role="alert"><p>{error}</p><button type="button" onClick={() => void load()} className="mt-2 font-semibold underline underline-offset-2">Try again</button></div>}
    {!loading && !error && guides.length > 0 && <ul className="mt-4 space-y-3">
      {guides.map((guide) => {
        const active = guideStatus(guide) === 'active';
        return <li key={guide.id} className={`rounded-xl border border-ink/10 p-3 text-sm ${active ? 'bg-white/70' : 'bg-transparent text-ink/55'}`}>
          <p className="font-semibold">{guide.recipient_label}</p>
          <p className="mt-0.5 text-xs text-ink/60">{statusLine(guide)} · {opensLine(guide)}</p>
          {active && confirming?.id === guide.id && <div className={`mt-2 rounded-lg p-2.5 ${confirming.action === 'off' ? 'bg-red-50/70' : 'bg-sage/10'}`}>
            <p className="text-xs text-ink/75">{confirming.action === 'off'
              ? `Turn off this link? ${guide.recipient_label} will see “This guide is no longer shared”.`
              : `Make a new link? The link ${guide.recipient_label} has now will stop working, so send them the new one.`}</p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busyId === guide.id} onClick={() => void (confirming.action === 'off' ? turnOff(guide) : makeNewLink(guide))} className={`rounded-lg px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${confirming.action === 'off' ? 'bg-red-700' : 'bg-sage'}`}>{busyId === guide.id ? 'Working…' : confirming.action === 'off' ? 'Turn off' : 'Make new link'}</button>
              <button type="button" disabled={busyId === guide.id} onClick={() => setConfirming(null)} className="memory-suggestion-secondary">Cancel</button>
            </div>
          </div>}
          {active && confirming?.id !== guide.id && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold">
            <button type="button" onClick={() => setEditing(guide)} className="text-sage hover:text-ink">Edit</button>
            <button type="button" onClick={() => setConfirming({ id: guide.id, action: 'link' })} className="text-sage hover:text-ink">New link</button>
            <button type="button" onClick={() => setConfirming({ id: guide.id, action: 'off' })} className="text-ink/55 hover:text-red-800">Turn off</button>
          </div>}
          {active && newLink?.id === guide.id && <div className="mt-2 text-xs">
            <p className="text-ink/70">Send {guide.recipient_label} this new link. It’s shown only here.</p>
            <GuideLinkShare url={newLink.url} inputId={`${instance}-guide-link-${guide.id}`} nickname={profile.nickname} senderName={guide.sender_name} />
            <button type="button" onClick={() => setNewLink(null)} className="mt-2 font-semibold text-ink/55 hover:text-ink">Done</button>
          </div>}
        </li>;
      })}
    </ul>}
    {actionError && <p className="mt-2 text-xs font-medium text-red-700" role="alert">{actionError}</p>}

    {editing && <GuideBuilder profile={profile} memories={memories} guide={editing === 'new' ? null : editing} onSave={save} onClose={() => setEditing(null)} />}
  </section>;
}
