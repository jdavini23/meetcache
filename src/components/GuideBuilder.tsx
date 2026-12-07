import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, Check, Copy, Loader2, Share2, X } from 'lucide-react';
import type { ChildMemory, ChildProfile } from '../lib/types';
import {
  draftGuide,
  guideBasicsFields,
  guideItemsFor,
  guideSectionLabels,
  type CareGuide,
  type GuideBasics,
  type GuideCandidate,
  type GuideDuration,
  type GuideSection,
} from '../lib/guides';

export interface GuideSaveInput {
  recipientLabel: string;
  senderName: string;
  basics: GuideBasics;
  items: ReturnType<typeof guideItemsFor>;
  duration?: GuideDuration;
}

export interface GuideSaveResult {
  error?: string;
  guideUrl?: string;
}

export interface GuideBuilderProps {
  profile: ChildProfile;
  memories: ChildMemory[];
  guide?: CareGuide | null;
  onSave: (input: GuideSaveInput) => Promise<GuideSaveResult>;
  onClose: () => void;
}

const durationOptions: { value: GuideDuration; label: string }[] = [
  { value: 'day', label: 'One evening (24 hours)' },
  { value: 'week', label: 'A week' },
  { value: 'never', label: 'Until I turn it off' },
];

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

// Lets a parent pick what to share with a grandparent or sitter. Nothing is
// included until the parent ticks it, and edits here never change a memory.
export default function GuideBuilder({ profile, memories, guide, onSave, onClose }: GuideBuilderProps) {
  const initial = useMemo(() => draftGuide(profile, memories, guide), [profile, memories, guide]);
  const [candidates, setCandidates] = useState<GuideCandidate[]>(initial.candidates);
  const [sectionOrder, setSectionOrder] = useState<GuideSection[]>(initial.sectionOrder);
  const [recipientLabel, setRecipientLabel] = useState(guide?.recipient_label ?? '');
  const [senderName, setSenderName] = useState(guide?.sender_name ?? '');
  const [basics, setBasics] = useState<GuideBasics>(guide?.basics ?? {});
  const [duration, setDuration] = useState<GuideDuration | 'keep'>(guide ? 'keep' : 'day');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sharedUrl, setSharedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Captured on window so Escape closes only this dialog, not the drawer behind it.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      if (!saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose, saving]);

  useEffect(() => {
    (sharedUrl ? doneRef.current : firstFieldRef.current)?.focus();
  }, [sharedUrl]);

  const visibleSections = sectionOrder.filter((section) => candidates.some((candidate) => candidate.section === section));
  const checkedCount = candidates.filter((candidate) => candidate.checked).length;

  const updateCandidate = (key: string, change: Partial<GuideCandidate>) => {
    setCandidates((current) => current.map((candidate) => candidate.key === key ? { ...candidate, ...change } : candidate));
  };

  const moveSection = (section: GuideSection, direction: -1 | 1) => {
    const index = visibleSections.indexOf(section);
    const neighbour = visibleSections[index + direction];
    if (!neighbour) return;
    setSectionOrder((current) => {
      const next = [...current];
      const from = next.indexOf(section);
      const to = next.indexOf(neighbour);
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!recipientLabel.trim()) {
      setError('Add who this guide is for.');
      firstFieldRef.current?.focus();
      return;
    }
    if (candidates.some((candidate) => candidate.checked && !candidate.text.trim())) {
      setError('One of the items you ticked is empty. Add some words or untick it.');
      return;
    }
    setSaving(true);
    setError('');
    const result = await onSave({
      recipientLabel: recipientLabel.trim(),
      senderName: senderName.trim(),
      basics,
      items: guideItemsFor(candidates, sectionOrder),
      ...(duration === 'keep' ? {} : { duration }),
    });
    setSaving(false);
    if (result.error) return setError(result.error);
    if (result.guideUrl) setSharedUrl(result.guideUrl);
    else onClose();
  };

  const shareLink = async () => {
    if (!sharedUrl) return;
    const title = `Caring for ${profile.nickname}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: `${title}: a quick guide from ${senderName.trim() || 'me'}.`, url: sharedUrl });
        return;
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === 'AbortError') return;
      }
    }
    await copyLink();
  };

  const copyLink = async () => {
    if (!sharedUrl) return;
    try {
      await navigator.clipboard.writeText(sharedUrl);
      setCopied(true);
    } catch {
      setError('Copy the link from the box above.');
    }
  };

  return createPortal(<div className="fixed inset-0 z-[60] flex items-end justify-center bg-ink/40 sm:items-center sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="guide-builder-title" className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[24px] bg-cream p-5 shadow-xl sm:rounded-[24px] sm:p-7">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="app-eyebrow">Care guide</p>
          <h2 id="guide-builder-title" className="mt-1 font-serif text-2xl">{sharedUrl ? 'Your guide is ready' : guide ? `Edit ${guide.recipient_label}’s guide` : `Share a guide to ${profile.nickname}`}</h2>
        </div>
        <button type="button" onClick={onClose} disabled={saving} className="rounded-lg p-2 text-ink/60 hover:bg-ink/5 hover:text-ink" aria-label="Close"><X className="size-5" /></button>
      </div>

      {sharedUrl ? <div className="mt-4 text-sm">
        <p className="leading-relaxed text-ink/70">Send this link to {recipientLabel.trim()}. They can open it on any phone without signing in. You’ll only see this link now, so share it before you close this.</p>
        <label className="sr-only" htmlFor="guide-link">Guide link</label>
        <input id="guide-link" readOnly value={sharedUrl} onFocus={(event) => event.target.select()} className="app-input mt-3 text-xs" />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void shareLink()} className="app-button"><Share2 className="size-4" />Share link</button>
          <button type="button" onClick={() => void copyLink()} className="memory-suggestion-secondary inline-flex items-center gap-1.5">{copied ? <><Check className="size-3.5" />Copied</> : <><Copy className="size-3.5" />Copy link</>}</button>
        </div>
        {error && <p className="mt-2 text-xs font-medium text-red-700" role="alert">{error}</p>}
        <button ref={doneRef} type="button" onClick={onClose} className="mt-6 text-sm font-semibold text-sage hover:text-ink">Done</button>
      </div> : <form onSubmit={submit} className="mt-4 space-y-7 text-sm" noValidate>
        <section className="grid gap-3 sm:grid-cols-2">
          <div><label className="block font-semibold">Who is it for?
            <input ref={firstFieldRef} value={recipientLabel} onChange={(event) => setRecipientLabel(event.target.value)} maxLength={80} className="app-input mt-1 font-normal" placeholder="Grandma Jo" required />
          </label>
            <span className="mt-1 block text-xs font-normal text-ink/55">Only used to label the link.</span>
          </div>
          <div><label className="block font-semibold">Your name, as they know you
            <input value={senderName} onChange={(event) => setSenderName(event.target.value)} maxLength={60} className="app-input mt-1 font-normal" placeholder="Sam" />
          </label>
            <span className="mt-1 block text-xs font-normal text-ink/55">Shown as “Shared by …”. Optional.</span>
          </div>
        </section>

        <section aria-labelledby="guide-basics-title">
          <h3 id="guide-basics-title" className="font-serif text-xl">The basics</h3>
          <p className="mt-1 text-xs text-ink/60">These go first in the guide. You type them; Cache never fills them in. Leave any blank.</p>
          <div className="mt-3 space-y-3">
            {guideBasicsFields.map((field) => <label key={field.key} className="block font-semibold">{field.label}
              <textarea value={basics[field.key] ?? ''} onChange={(event) => setBasics((current) => ({ ...current, [field.key]: event.target.value }))} maxLength={1000} rows={2} className="app-input mt-1 font-normal" placeholder={field.placeholder} />
            </label>)}
          </div>
        </section>

        <section aria-labelledby="guide-items-title">
          <h3 id="guide-items-title" className="font-serif text-xl">What to share</h3>
          <p className="mt-1 text-xs text-ink/60">Tick what {recipientLabel.trim() || 'they'} should know. Rewording here changes this guide only, not what Cache remembers. {checkedCount} selected.</p>
          {visibleSections.length === 0 && <p className="mt-3 text-ink/65">Nothing saved yet. Add the basics now, and come back once Cache remembers more about {profile.nickname}.</p>}
          {visibleSections.map((section, index) => <fieldset key={section} className="mt-4 rounded-2xl border border-ink/10 bg-white/70 p-4">
            <div className="flex items-center justify-between gap-2">
              <legend className="font-semibold">{guideSectionLabels[section]}</legend>
              <span className="flex gap-1">
                <button type="button" onClick={() => moveSection(section, -1)} disabled={index === 0} className="rounded p-1 text-ink/55 hover:bg-ink/5 disabled:opacity-30" aria-label={`Move ${guideSectionLabels[section]} up`}><ArrowUp className="size-4" /></button>
                <button type="button" onClick={() => moveSection(section, 1)} disabled={index === visibleSections.length - 1} className="rounded p-1 text-ink/55 hover:bg-ink/5 disabled:opacity-30" aria-label={`Move ${guideSectionLabels[section]} down`}><ArrowDown className="size-4" /></button>
              </span>
            </div>
            <ul className="mt-2 space-y-3">
              {candidates.filter((candidate) => candidate.section === section).map((candidate) => <li key={candidate.key}>
                <label className="flex items-start gap-2.5">
                  <input type="checkbox" checked={candidate.checked} onChange={(event) => updateCandidate(candidate.key, { checked: event.target.checked })} className="mt-1 size-4 shrink-0 accent-sage" />
                  <span className={candidate.checked ? 'text-ink' : 'text-ink/70'}>{candidate.original}</span>
                </label>
                {candidate.checked && <div className="ml-6 mt-1.5">
                  <label className="sr-only" htmlFor={`guide-text-${candidate.key}`}>Wording for this guide</label>
                  <textarea id={`guide-text-${candidate.key}`} value={candidate.text} onChange={(event) => updateCandidate(candidate.key, { text: event.target.value })} maxLength={2000} rows={2} className="app-input text-sm" />
                  {candidate.text !== candidate.original && <button type="button" onClick={() => updateCandidate(candidate.key, { text: candidate.original })} className="mt-1 text-xs font-semibold text-ink/55 hover:text-ink">Use the original wording</button>}
                </div>}
              </li>)}
            </ul>
          </fieldset>)}
        </section>

        <fieldset>
          <legend className="font-serif text-xl">How long should the link work?</legend>
          <div className="mt-2 space-y-2">
            {guide && <label className="flex items-center gap-2"><input type="radio" name="guide-duration" checked={duration === 'keep'} onChange={() => setDuration('keep')} className="accent-sage" />{guide.expires_at ? `Keep it until ${formatDate(guide.expires_at)}` : 'Keep it until I turn it off'}</label>}
            {durationOptions.map((option) => <label key={option.value} className="flex items-center gap-2"><input type="radio" name="guide-duration" checked={duration === option.value} onChange={() => setDuration(option.value)} className="accent-sage" />{guide && option.value !== 'never' ? `${option.label} from now` : option.label}</label>)}
          </div>
        </fieldset>

        {error && <p className="text-xs font-medium text-red-700" role="alert">{error}</p>}
        <div className="flex flex-wrap items-center gap-3 border-t border-ink/10 pt-5">
          <button type="submit" disabled={saving} className="app-button">{saving && <Loader2 className="size-4 animate-spin" />}{saving ? 'Saving…' : guide ? 'Save changes' : 'Create link'}</button>
          <button type="button" onClick={onClose} disabled={saving} className="text-sm font-semibold text-ink/60 hover:text-ink">Cancel</button>
        </div>
      </form>}
    </div>
  </div>, document.body);
}
