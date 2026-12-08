import { useLayoutEffect } from 'react';
import type { FormEvent, KeyboardEvent, RefObject } from 'react';
import { ArrowUp, Loader2, Square } from 'lucide-react';

// The composer grows with its text up to this share of the screen, then scrolls.
const MAX_VIEWPORT_SHARE = 0.4;

interface ChatComposerProps {
  value: string;
  placeholder: string;
  sending: boolean;
  stopping: boolean;
  // Phones and tablets: Return adds a line, because their keyboards have no Shift+Enter habit.
  coarsePointer: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
}

export default function ChatComposer({ value, placeholder, sending, stopping, coarsePointer, inputRef, onChange, onSubmit, onStop }: ChatComposerProps) {
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = 'auto';
    if (!input.scrollHeight) { input.style.height = ''; return; }
    const maxHeight = Math.max(96, Math.round(window.innerHeight * MAX_VIEWPORT_SHARE));
    input.style.height = `${Math.min(input.scrollHeight, maxHeight)}px`;
    input.style.overflowY = input.scrollHeight > maxHeight ? 'auto' : 'hidden';
  }, [value, inputRef]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || coarsePointer) return;
    event.preventDefault();
    onSubmit();
  };

  return <div className="flex flex-col gap-2">
    <form onSubmit={handleSubmit} className="chat-composer flex items-end gap-2 rounded-3xl border border-ink/15 bg-white py-1.5 pl-4 pr-1.5 shadow-[0_12px_28px_-20px_rgba(43,38,34,0.45)] transition focus-within:border-clay/50 focus-within:ring-4 focus-within:ring-clay/10">
      <label className="sr-only" htmlFor="chat-message">Message Cache</label>
      <textarea ref={inputRef} id="chat-message" rows={1} value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={handleKeyDown} className="min-h-11 w-full min-w-0 flex-1 resize-none overflow-hidden bg-transparent py-2.5 text-base leading-normal text-ink outline-none placeholder:text-ink/50 pointer-fine:text-[15px]" placeholder={placeholder} maxLength={4000} required aria-describedby={coarsePointer ? 'chat-guidance-note' : 'chat-keyboard-help chat-guidance-note'} />
      {sending
        ? <button type="button" onClick={onStop} disabled={stopping} className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-cream transition hover:opacity-90 active:scale-[0.97] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay focus-visible:ring-offset-2" aria-label={stopping ? 'Stopping reply' : 'Stop reply'}>{stopping ? <Loader2 className="size-4 animate-spin" /> : <Square className="size-3.5 fill-current" />}</button>
        : <button type="submit" disabled={!value.trim()} className="grid size-11 shrink-0 place-items-center rounded-full bg-clay text-white transition hover:opacity-90 active:scale-[0.97] disabled:cursor-not-allowed disabled:bg-linen disabled:text-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay focus-visible:ring-offset-2" aria-label="Send message"><ArrowUp className="size-[18px]" strokeWidth={2.4} /></button>}
    </form>
    <p className="flex flex-wrap justify-center gap-x-3 px-2 text-center text-[11px] leading-relaxed text-ink/60">
      <span id="chat-guidance-note">General parenting guidance, not medical or emergency care.</span>
      {!coarsePointer && <span id="chat-keyboard-help">Enter to send <span aria-hidden="true">·</span> Shift+Enter for a new line</span>}
    </p>
  </div>;
}
