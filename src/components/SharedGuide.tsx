import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { formatChildAge } from '../lib/childAge';
import { groupGuideItems, guideBasicsFields, type SharedGuideData } from '../lib/guides';

export interface SharedGuideProps {
  token: string | null;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; guide: SharedGuideData }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

// The page a grandparent or sitter opens from a care guide link. No login.
export default function SharedGuide({ token }: SharedGuideProps) {
  const [state, setState] = useState<LoadState>(token ? { status: 'loading' } : { status: 'unavailable' });

  const load = useCallback(async () => {
    if (!token) return;
    setState({ status: 'loading' });
    try {
      const response = await fetch(`/api/g/${token}`, { cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (response.status === 404) return setState({ status: 'unavailable' });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.guide) {
        return setState({ status: 'error', message: body?.error ?? 'This guide could not load right now.' });
      }
      setState({ status: 'ready', guide: body.guide });
    } catch {
      setState({ status: 'error', message: 'This guide could not load. Check your connection and try again.' });
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (state.status === 'ready') document.title = `Caring for ${state.guide.nickname}`;
  }, [state]);

  return <div className="min-h-screen bg-cream px-4 py-8 text-ink sm:py-12">
    <main className="mx-auto max-w-xl">
      {state.status === 'loading' && <p className="flex items-center gap-2 text-sm text-ink/60" role="status"><Loader2 className="size-4 animate-spin" />Opening the guide…</p>}
      {state.status === 'unavailable' && <div className="rounded-[24px] border border-ink/10 bg-white/70 p-6">
        <h1 className="font-serif text-2xl">This guide is no longer shared</h1>
      </div>}
      {state.status === 'error' && <div className="rounded-[24px] border border-ink/10 bg-white/70 p-6" role="alert">
        <p className="text-sm text-ink/75">{state.message}</p>
        <button type="button" onClick={() => void load()} className="app-button mt-4">Try again</button>
      </div>}
      {state.status === 'ready' && <GuideBody guide={state.guide} />}
    </main>
  </div>;
}

function GuideBody({ guide }: { guide: SharedGuideData }) {
  const sharer = guide.sender_name || `${guide.nickname}’s parent`;
  const basics = guideBasicsFields.filter((field) => guide.basics[field.key]);
  const groups = groupGuideItems(guide.items);

  return <article>
    <p className="app-eyebrow">For {guide.recipient_label}</p>
    <h1 className="mt-2 font-serif text-4xl leading-tight">Caring for {guide.nickname}</h1>
    <p className="mt-2 text-sm text-ink/65">{formatChildAge(guide.birth_month, guide.birth_year)}{guide.pronouns ? ` · ${guide.pronouns}` : ''} · Shared by {sharer}</p>

    {basics.length > 0 && <section className="mt-7 rounded-[20px] border border-terracotta/25 bg-white p-5" aria-labelledby="guide-basics">
      <h2 id="guide-basics" className="font-serif text-xl">The basics</h2>
      <dl className="mt-3 space-y-3 text-sm">
        {basics.map((field) => <div key={field.key}>
          <dt className="font-semibold">{field.label}</dt>
          <dd className="mt-0.5 whitespace-pre-line leading-relaxed text-ink/75">{guide.basics[field.key]}</dd>
        </div>)}
      </dl>
    </section>}

    {groups.map((group) => <section key={group.section} className="mt-7" aria-label={group.label}>
      <h2 className="font-serif text-xl">{group.label}</h2>
      <ul className="mt-2 space-y-2 text-[15px] leading-relaxed text-ink/80">
        {group.texts.map((text, index) => <li key={index} className="whitespace-pre-line border-l-2 border-sage/40 pl-3">{text}</li>)}
      </ul>
    </section>)}

    {basics.length === 0 && groups.length === 0 && <p className="mt-7 text-sm text-ink/65">Nothing has been added to this guide yet.</p>}

    <footer className="mt-10 border-t border-ink/10 pt-5 text-xs leading-relaxed text-ink/55">
      <p>Shared by {sharer} with Cache. {guide.sender_name ?? 'They'} can update or turn off this guide at any time.</p>
      <a href="/" rel="noreferrer" className="mt-2 inline-block underline underline-offset-2 hover:text-ink">What is Cache?</a>
    </footer>
  </article>;
}
