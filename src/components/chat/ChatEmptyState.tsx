import { ArrowRight } from 'lucide-react';

interface ChatEmptyStateProps {
  nickname: string;
  prompts: string[];
  onPick: (prompt: string) => void;
}

// A new conversation opens on a question, with a few ways in for a tired parent.
export default function ChatEmptyState({ nickname, prompts, onPick }: ChatEmptyStateProps) {
  return <div className="max-w-[680px] pt-6 sm:pt-12">
    <h2 className="font-serif text-[34px] font-medium leading-[1.15] tracking-[-0.01em] text-ink sm:text-5xl">What’s going on with {nickname}?</h2>
    <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink/70 sm:text-base">Start in the middle. Cache already knows {nickname}’s routines and what’s been hard lately, so rough words are fine.</p>
    <ul className="mt-7 border-t border-ink/10" aria-label="Ways to start">
      {prompts.map((prompt) => <li key={prompt} className="border-b border-ink/10">
        <button type="button" onClick={() => onPick(prompt)} className="group flex min-h-14 w-full items-center justify-between gap-4 py-3 text-left text-[15px] leading-snug text-ink transition hover:text-moss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay">
          {prompt}<ArrowRight className="size-4 shrink-0 text-ink/50 transition group-hover:translate-x-0.5 group-hover:text-moss" aria-hidden="true" />
        </button>
      </li>)}
    </ul>
  </div>;
}
