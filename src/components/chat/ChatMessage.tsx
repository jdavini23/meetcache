import type { ReactNode } from 'react';
import ChatMarkdown from '../ChatMarkdown';
import type { Message } from '../../lib/types';

interface ChatMessageProps {
  message: Message;
  // Shown beside a reply on wide screens: the saved notes it used.
  aside?: ReactNode;
  children?: ReactNode;
}

// The parent's words sit in a compact bubble; Cache's replies read as full-width
// prose in the serif face, so the two voices are told apart by type, not labels.
export default function ChatMessage({ message, aside, children }: ChatMessageProps) {
  if (message.role === 'parent') {
    return <article className="ml-auto w-fit max-w-[85%] whitespace-pre-line break-words rounded-[20px] rounded-br-md bg-ink px-4 py-3 text-[15px] leading-relaxed text-cream sm:max-w-[min(480px,85%)]" aria-label="Your message">
      {message.content}
    </article>;
  }

  return <div className="xl:grid xl:grid-cols-[minmax(0,680px)_220px] xl:gap-6">
    <article className="min-w-0 break-words font-serif text-base leading-[1.65] text-ink sm:text-[17px]" aria-label="Cache response">
      <ChatMarkdown content={message.content} />
      {children}
    </article>
    {aside}
  </div>;
}
