import { Bookmark, ChevronDown } from 'lucide-react';
import type { UsedMemory } from '../../lib/types';

function countLabel(count: number) {
  return `${count} saved note${count === 1 ? '' : 's'}`;
}

// Narrow screens: a chip that opens the notes a reply drew on.
export function UsedNotesDisclosure({ memories, onOpen }: { memories: UsedMemory[]; onOpen?: () => void }) {
  if (!memories.length) return null;
  return <details className="group mt-4 font-sans text-sm" onToggle={(event) => { if (event.currentTarget.open) onOpen?.(); }}>
    <summary className="flex min-h-9 w-fit cursor-pointer list-none items-center gap-1.5 rounded-full border border-sage/40 bg-mist/60 px-3 py-1.5 text-[13px] text-moss transition hover:bg-mist focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay [&::-webkit-details-marker]:hidden">
      <Bookmark className="size-3.5" aria-hidden="true" /><span>Used {countLabel(memories.length)}</span><ChevronDown className="size-3.5 transition group-open:rotate-180" aria-hidden="true" />
    </summary>
    <ul className="mt-2 space-y-1.5" aria-label="Saved notes used for this reply">
      {memories.map((memory, index) => <li key={`${memory.memory_id ?? 'deleted'}-${index}`} className="border-l-2 border-sage py-1 pl-3 leading-relaxed text-ink/80">{memory.content}</li>)}
    </ul>
  </details>;
}

// Wide screens: the same notes sit in the margin beside the reply, always visible.
export function UsedNotesMargin({ memories }: { memories: UsedMemory[] }) {
  if (!memories.length) return null;
  return <aside className="flex flex-col gap-2.5 pt-1 font-sans" aria-label="Saved notes used for this reply">
    <p className="flex items-center gap-1.5 text-xs text-ink/65"><Bookmark className="size-3.5 text-moss" aria-hidden="true" />Cache used {countLabel(memories.length)}</p>
    <ul className="flex flex-col gap-2.5">
      {memories.map((memory, index) => <li key={`${memory.memory_id ?? 'deleted'}-${index}`} className="border-l-2 border-sage px-3 py-1.5 text-[13px] leading-relaxed text-ink/80">{memory.content}</li>)}
    </ul>
  </aside>;
}
