import { useState } from 'react';
import type { MemorySuggestion } from '../../lib/types';

export interface SuggestionResolveError {
  message: string;
  limitReached: boolean;
}

interface MemorySuggestionCardProps {
  suggestions: MemorySuggestion[];
  onResolve: (suggestion: MemorySuggestion, action: 'accept' | 'reject', content?: string) => Promise<SuggestionResolveError | null>;
  onManage: () => void;
}

const primaryButton = 'min-h-11 rounded-xl bg-moss px-4 text-sm font-semibold text-white transition hover:bg-ink disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay focus-visible:ring-offset-2';
const secondaryButton = 'min-h-11 rounded-xl border border-ink/15 bg-white px-4 text-sm text-ink transition hover:border-ink/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay';
const quietButton = 'min-h-11 rounded-xl px-2 text-sm text-ink/65 transition hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay';

// Cache offers notes worth remembering; nothing is saved unless the parent saves it.
export default function MemorySuggestionCard({ suggestions, onResolve, onManage }: MemorySuggestionCardProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [resolveError, setResolveError] = useState<SuggestionResolveError | null>(null);
  if (!suggestions.length) return null;

  const resolve = async (suggestion: MemorySuggestion, action: 'accept' | 'reject', content?: string) => {
    setResolveError(null);
    const nextError = await onResolve(suggestion, action, content);
    if (nextError) {
      setResolveError(nextError);
      return;
    }
    setEditingId(null);
  };

  return <section className="mt-5 rounded-2xl bg-mist p-4 font-sans" aria-label="Memory suggestions">
    <p className="text-sm font-semibold text-ink">Remember this for next time?</p>
    <p className="mt-0.5 text-xs leading-relaxed text-ink/65">Only notes you save are kept.</p>
    <div className="mt-3 space-y-3">
      {suggestions.map((suggestion) => <div key={suggestion.id}>
        {editingId === suggestion.id ? <>
          <label className="sr-only" htmlFor={`memory-suggestion-${suggestion.id}`}>Edit memory suggestion</label>
          <textarea id={`memory-suggestion-${suggestion.id}`} value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={280} className="app-input min-h-20 resize-y bg-white" />
          <div className="mt-2 flex flex-wrap gap-2"><button type="button" onClick={() => void resolve(suggestion, 'accept', draft)} disabled={!draft.trim()} className={primaryButton}>Save note</button><button type="button" onClick={() => setEditingId(null)} className={quietButton}>Cancel</button></div>
        </> : <>
          <p className="font-serif text-[15px] leading-normal text-ink sm:text-base">{suggestion.suggested_content}</p>
          <div className="mt-2.5 flex flex-wrap gap-2"><button type="button" onClick={() => void resolve(suggestion, 'accept')} className={primaryButton}>Save note</button><button type="button" onClick={() => { setDraft(suggestion.suggested_content); setEditingId(suggestion.id); }} className={secondaryButton}>Edit</button><button type="button" onClick={() => void resolve(suggestion, 'reject')} className={quietButton}>Not now</button></div>
        </>}
      </div>)}
    </div>
    {resolveError && <div className="mt-3 rounded-xl border border-red-700/15 bg-red-50 px-3 py-2.5 text-xs text-red-800" role="alert">
      <p>{resolveError.message}</p>
      {resolveError.limitReached && <button type="button" onClick={onManage} className="mt-1.5 font-semibold underline underline-offset-2">Manage saved notes</button>}
    </div>}
  </section>;
}
