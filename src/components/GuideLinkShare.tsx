import { useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';

export interface GuideLinkShareProps {
  url: string;
  inputId: string;
  nickname: string;
  senderName?: string | null;
}

// The one moment a guide link is visible: share it through the phone's share sheet or copy it.
export default function GuideLinkShare({ url, inputId, nickname, senderName }: GuideLinkShareProps) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError('Copy the link from the box above.');
    }
  };

  const shareLink = async () => {
    const title = `Caring for ${nickname}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, text: `${title}: a quick guide from ${senderName?.trim() || 'me'}.`, url });
        return;
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === 'AbortError') return;
      }
    }
    await copyLink();
  };

  return <div>
    <label className="sr-only" htmlFor={inputId}>Guide link</label>
    <input id={inputId} readOnly value={url} onFocus={(event) => event.target.select()} className="app-input mt-3 text-xs" />
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" onClick={() => void shareLink()} className="app-button"><Share2 className="size-4" />Share link</button>
      <button type="button" onClick={() => void copyLink()} className="memory-suggestion-secondary inline-flex items-center gap-1.5">{copied ? <><Check className="size-3.5" />Copied</> : <><Copy className="size-3.5" />Copy link</>}</button>
    </div>
    {error && <p className="mt-2 text-xs font-medium text-red-700" role="alert">{error}</p>}
  </div>;
}
