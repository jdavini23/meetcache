import { Fragment, FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { AlertCircle, ArrowRight, ChevronDown, ChevronUp, Info, Loader2, Lock, LogOut, Mail, Pencil, Sparkles, UserRound, X } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { formatChildAge, isChildAgeSupported } from '../lib/childAge';
import type { ChildMemory, ChildProfile, Conversation, Household, MemorySuggestion, Message, UsedMemory } from '../lib/types';
import ChatComposer from './chat/ChatComposer';
import ChatEmptyState from './chat/ChatEmptyState';
import ChatMessage from './chat/ChatMessage';
import MemorySuggestionCard, { type SuggestionResolveError } from './chat/MemorySuggestionCard';
import { UsedNotesDisclosure, UsedNotesMargin } from './chat/UsedNotes';
import { useMediaQuery } from '../lib/useMediaQuery';
import { parseServerSentEvents } from '../lib/chatStream';
import FamilyPanel, { type InviteResult } from './FamilyPanel';
import PlanPanel from './PlanPanel';
import GuidesPanel from './GuidesPanel';
import MemoryManager from './MemoryManager';
import WaitlistForm from './WaitlistForm';

type AppState = 'loading' | 'signed-out' | 'onboarding' | 'ready' | 'error' | 'deleted';

interface FailedChatRequest {
  content: string;
  clientRequestId: string;
}

function ageLabel(profile: ChildProfile) {
  return formatChildAge(profile.birth_month, profile.birth_year);
}

function profileUpdatedLabel(updatedAt: string) {
  const updated = new Date(updatedAt);
  if (Number.isNaN(updated.getTime())) return 'Last updated recently';

  const daysSinceUpdate = Math.floor((Date.now() - updated.getTime()) / 86_400_000);
  if (daysSinceUpdate <= 0) return 'Updated today';
  if (daysSinceUpdate === 1) return 'Updated yesterday';
  return `Updated ${new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(updated)}`;
}

const currentYear = new Date().getFullYear();

function starterPromptsFor(nickname: string) {
  return [
    `Help me think through a hard moment with ${nickname}.`,
    `What can I try when ${nickname} has big feelings?`,
    `How can I make a transition easier for ${nickname}?`,
  ];
}

// Stored inside parent_notes so chat receives it on the existing parent-notes line.
// A separate column would mean editing the system prompt text.
const ALREADY_TRIED_HEADER = 'Already tried:\n';

function composeParentNotes(alreadyTried: string, parentNotes: string) {
  const tried = alreadyTried.trim();
  const notes = parentNotes.trim();
  if (!tried) return notes || null;
  if (!notes) return `${ALREADY_TRIED_HEADER}${tried}`;
  return `${ALREADY_TRIED_HEADER}${tried}\n\n${notes}`;
}

function splitParentNotes(stored: string | null | undefined) {
  if (!stored?.startsWith(ALREADY_TRIED_HEADER)) return { alreadyTried: '', parentNotes: stored ?? '' };
  const body = stored.slice(ALREADY_TRIED_HEADER.length);
  const dividerAt = body.indexOf('\n\n');
  if (dividerAt === -1) return { alreadyTried: body, parentNotes: '' };
  return { alreadyTried: body.slice(0, dividerAt), parentNotes: body.slice(dividerAt + 2) };
}

// Messages loaded per page; older ones load on request.
const MESSAGE_PAGE_SIZE = 50;

type MemoryUseRow = {
  assistant_message_id: string;
  child_memory_id: string | null;
  memory_type_snapshot: UsedMemory['memory_type'];
  content_snapshot: string;
};

// Loads the newest page of messages, or the page just before `before`, oldest first,
// with the memories each reply used.
async function fetchMessagePage(conversationId: string, userId: string, before?: string) {
  let query = supabase.from('messages').select().eq('conversation_id', conversationId);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(MESSAGE_PAGE_SIZE + 1);
  if (error) return { messages: [] as Message[], hasEarlier: false, error };
  const rows = (data ?? []) as Message[];
  const page = rows.slice(0, MESSAGE_PAGE_SIZE)
    .sort((left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime());
  const assistantIds = page.filter((message) => message.role === 'assistant').map((message) => message.id);
  const memoryUsesByMessage: Record<string, UsedMemory[]> = {};
  if (assistantIds.length) {
    const { data: memoryUseData } = await supabase.from('memory_message_uses')
      .select('assistant_message_id, child_memory_id, memory_type_snapshot, content_snapshot')
      .eq('user_id', userId)
      .in('assistant_message_id', assistantIds)
      .order('created_at');
    for (const use of (memoryUseData ?? []) as MemoryUseRow[]) {
      (memoryUsesByMessage[use.assistant_message_id] ??= []).push({
        memory_id: use.child_memory_id,
        memory_type: use.memory_type_snapshot,
        content: use.content_snapshot,
      });
    }
  }
  return {
    messages: page.map((message) => ({ ...message, used_memories: memoryUsesByMessage[message.id] ?? [] })),
    hasEarlier: rows.length > MESSAGE_PAGE_SIZE,
    error: null,
  };
}

const CHAT_POLL_INTERVAL_MS = 1_000;
// How long to wait for the server to start answering. A streamed reply then
// has until CHAT_REQUEST_TIMEOUT_MS to finish.
const CHAT_ATTEMPT_TIMEOUT_MS = 10_000;
const CHAT_REQUEST_TIMEOUT_MS = 95_000;

type ChatResponseBody = { parentMessage?: Message; message?: Message; error?: string; code?: string; status?: string; requestId?: string };

type ChatStreamOutcome =
  | { type: 'done'; body: ChatResponseBody }
  | { type: 'error'; error: string; requestId?: string }
  | { type: 'incomplete' };

async function readChatStream(stream: ReadableStream<Uint8Array>, onDelta: (text: string) => void): Promise<ChatStreamOutcome> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) buffer += decoder.decode(value, { stream: true });
      if (done) buffer += decoder.decode() + '\n\n';
      const parsed = parseServerSentEvents(buffer);
      buffer = parsed.rest;
      for (const { event, data } of parsed.events) {
        const payload = (data ?? {}) as { text?: unknown; error?: unknown; requestId?: unknown } & ChatResponseBody;
        if (event === 'delta' && typeof payload.text === 'string') onDelta(payload.text);
        if (event === 'done' && payload.message && payload.parentMessage) return { type: 'done', body: payload };
        if (event === 'error') {
          return {
            type: 'error',
            error: typeof payload.error === 'string' ? payload.error : 'Cache could not respond right now. Please try again.',
            requestId: typeof payload.requestId === 'string' ? payload.requestId : undefined,
          };
        }
      }
      if (done) return { type: 'incomplete' };
    }
  } finally {
    reader.releaseLock();
  }
}

class ChatRequestError extends Error {
  requestId?: string;
  code?: string;

  constructor(message: string, requestId?: string, code?: string) {
    super(message);
    this.name = 'ChatRequestError';
    this.requestId = requestId;
    this.code = code;
  }
}

// Thrown when the parent taps Stop, so the request loop ends instead of retrying.
class ChatStoppedError extends Error {
  constructor() {
    super('The parent stopped this reply.');
    this.name = 'ChatStoppedError';
  }
}

// Resolves early when the signal aborts, so Stop never waits out a poll interval.
const wait = (duration: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const timer = window.setTimeout(resolve, duration);
  signal?.addEventListener('abort', () => { window.clearTimeout(timer); resolve(); }, { once: true });
});

// Unsent messages are kept on this device per parent and child, and removed on sign-out.
const CHAT_DRAFT_STORAGE_PREFIX = 'cache-chat-draft:';

function readChatDraft(key: string) {
  try { return window.localStorage.getItem(key) ?? ''; } catch { return ''; }
}

function writeChatDraft(key: string, value: string) {
  try {
    if (value.trim()) window.localStorage.setItem(key, value.slice(0, 4000));
    else window.localStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}

export function clearChatDrafts() {
  try {
    const keys: string[] = [];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(CHAT_DRAFT_STORAGE_PREFIX)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch { /* storage unavailable */ }
}

function useModalFocus(
  isOpen: boolean,
  dialogRef: RefObject<HTMLElement | null>,
  onClose: () => void,
  initialFocusRef?: RefObject<HTMLElement | null>,
  returnFocusRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!isOpen) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const focusableSelector = 'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';
    // Roving-tabindex controls (inactive tabs) are focusable by script but not by Tab, so they
    // must not count as the trap's first or last stop.
    const focusableElements = (): HTMLElement[] => {
      if (!dialog) return [];
      const elements: HTMLElement[] = Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector));
      return elements.filter((element) => element.tabIndex >= 0);
    };
    (initialFocusRef?.current ?? focusableElements()[0])?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const elements = focusableElements();
      if (elements.length === 0) return;
      const firstElement = elements[0];
      const lastElement = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      (returnFocusRef?.current ?? previouslyFocused)?.focus();
    };
  }, [dialogRef, initialFocusRef, isOpen, onClose, returnFocusRef]);
}

interface ProfileFormProps {
  initialProfile?: ChildProfile;
  onSave: (profile: ChildProfile) => void;
  onCancel?: () => void;
}

type ProfileField = 'nickname' | 'birthDate' | 'routines' | 'challenges';
type ProfileErrors = Partial<Record<ProfileField, string>>;

interface ProfileValues {
  nickname: string;
  birthMonth: string;
  birthYear: string;
  pronouns: string;
  routines: string;
  challenges: string;
  alreadyTried: string;
  parentNotes: string;
}

function validateProfile(values: ProfileValues): ProfileErrors {
  const errors: ProfileErrors = {};
  const month = Number(values.birthMonth);
  const year = Number(values.birthYear);
  if (!values.nickname.trim()) errors.nickname = 'Add the name you use for your child.';
  if (!month || !year || month < 1 || month > 12) errors.birthDate = 'Choose a birth month and year.';
  else if (!isChildAgeSupported(month, year)) {
    const now = new Date();
    const ageMonths = (now.getFullYear() - year) * 12 + (now.getMonth() + 1 - month);
    errors.birthDate = ageMonths < 12
      ? 'Cache is built for ages 1 through 6, so it isn’t ready for babies yet. If the birth month and year look wrong, you can fix them here.'
      : 'Cache is built for ages 1 through 6, so it can’t help with this age yet. If the birth month and year look wrong, you can fix them here.';
  }
  if (!values.routines.trim()) errors.routines = 'Share a little about your child’s usual routines.';
  if (!values.challenges.trim()) errors.challenges = 'Share what feels challenging right now.';
  return errors;
}

interface FormSectionProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

function FormSection({ eyebrow, title, description, children }: FormSectionProps) {
  return <section className="context-form-section">
    <p className="app-eyebrow">{eyebrow}</p>
    <h2 className="mt-2 font-serif text-2xl">{title}</h2>
    <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink/65">{description}</p>
    <div className="mt-5">{children}</div>
  </section>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return <span id={id} className="context-field-error" role="alert"><AlertCircle className="size-3.5 shrink-0" />{message}</span>;
}

function CharacterCount({ current, maximum }: { current: number; maximum: number }) {
  return <span className="context-character-count" aria-live="polite">{current} / {maximum}</span>;
}

function ProfileForm({ initialProfile, onSave, onCancel }: ProfileFormProps) {
  const storedNotes = splitParentNotes(initialProfile?.parent_notes);
  const [values, setValues] = useState<ProfileValues>({
    nickname: initialProfile?.nickname ?? '', birthMonth: String(initialProfile?.birth_month ?? ''), birthYear: String(initialProfile?.birth_year ?? ''),
    pronouns: initialProfile?.pronouns ?? '', routines: initialProfile?.routines ?? '', challenges: initialProfile?.challenges ?? '',
    alreadyTried: storedNotes.alreadyTried, parentNotes: storedNotes.parentNotes,
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [errors, setErrors] = useState<ProfileErrors>({});
  const [touched, setTouched] = useState<Partial<Record<ProfileField, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [optionalDetailsOpen, setOptionalDetailsOpen] = useState(Boolean(initialProfile?.pronouns || storedNotes.parentNotes));
  const nicknameRef = useRef<HTMLInputElement>(null);
  const birthMonthRef = useRef<HTMLSelectElement>(null);
  const routinesRef = useRef<HTMLTextAreaElement>(null);
  const challengesRef = useRef<HTMLTextAreaElement>(null);

  const updateValue = <Field extends keyof ProfileValues>(field: Field, value: ProfileValues[Field]) => {
    const nextValues = { ...values, [field]: value };
    setValues(nextValues);
    setErrors(validateProfile(nextValues));
    setSaveError('');
  };

  const markTouched = (field: ProfileField) => {
    setTouched((current) => ({ ...current, [field]: true }));
    setErrors(validateProfile(values));
  };

  const displayedError = (field: ProfileField) => submitted || touched[field] ? errors[field] : undefined;
  const describedBy = (helpId: string, errorId: string, error?: string) => error ? `${helpId} ${errorId}` : helpId;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const nextErrors = validateProfile(values);
    setSubmitted(true);
    setTouched({ nickname: true, birthDate: true, routines: true, challenges: true });
    setErrors(nextErrors);
    const firstInvalid = Object.keys(nextErrors)[0] as ProfileField | undefined;
    if (firstInvalid) {
      const fields = { nickname: nicknameRef, birthDate: birthMonthRef, routines: routinesRef, challenges: challengesRef };
      window.setTimeout(() => fields[firstInvalid]?.current?.focus(), 0);
      return;
    }

    const parentNotes = composeParentNotes(values.alreadyTried, values.parentNotes);
    if (parentNotes && parentNotes.length > 2000) {
      setSaveError('We couldn’t save that. Your answers are still here, so you can try again.');
      return;
    }
    setSaving(true);
    setSaveError('');
    const payload = {
      nickname: values.nickname.trim(), birth_month: Number(values.birthMonth), birth_year: Number(values.birthYear), pronouns: values.pronouns.trim() || null,
      routines: values.routines.trim(), challenges: values.challenges.trim(), parent_notes: parentNotes,
    };
    const request = initialProfile
      ? supabase.from('child_profiles').update(payload).eq('id', initialProfile.id).select().single()
      : supabase.from('child_profiles').insert(payload).select().single();
    const { data, error: saveError } = await request;
    setSaving(false);
    if (saveError || !data) {
      setSaveError('We couldn’t save that. Your answers are still here, so you can try again.');
      return;
    }
    onSave(data as ChildProfile);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {submitted && Object.keys(errors).length > 0 && <div className="context-error-summary" role="alert"><AlertCircle className="mt-0.5 size-4 shrink-0" /><p>A few things need a look. Check the fields marked below.</p></div>}
      <FormSection eyebrow="The essentials" title="About your child" description="A nickname is fine. Their age helps Cache suggest ideas that fit.">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="context-form-label" htmlFor="profile-nickname">Child’s nickname <span aria-hidden="true" className="text-terracotta">*</span><input ref={nicknameRef} id="profile-nickname" value={values.nickname} onChange={(event) => updateValue('nickname', event.target.value)} onBlur={() => markTouched('nickname')} className="app-input mt-2" placeholder="Milo" maxLength={80} required aria-required="true" aria-invalid={Boolean(displayedError('nickname'))} aria-describedby={describedBy('profile-nickname-help', 'profile-nickname-error', displayedError('nickname'))} /><span id="profile-nickname-help" className="context-field-help">Use the name that feels natural at home.</span><FieldError id="profile-nickname-error" message={displayedError('nickname')} /></label>
          <fieldset className="context-form-label" aria-describedby={describedBy('profile-birth-help', 'profile-birth-error', displayedError('birthDate'))}><legend>Birth month and year <span aria-hidden="true" className="text-terracotta">*</span></legend><div className="mt-2 grid grid-cols-2 gap-2"><label className="sr-only" htmlFor="profile-birth-month">Birth month</label><select ref={birthMonthRef} id="profile-birth-month" value={values.birthMonth} onChange={(event) => updateValue('birthMonth', event.target.value)} onBlur={() => markTouched('birthDate')} className="app-input" required aria-required="true" aria-invalid={Boolean(displayedError('birthDate'))}><option value="">Month</option>{Array.from({ length: 12 }, (_, index) => <option key={index + 1} value={index + 1}>{new Date(2000, index, 1).toLocaleString('en', { month: 'long' })}</option>)}</select><label className="sr-only" htmlFor="profile-birth-year">Birth year</label><select id="profile-birth-year" value={values.birthYear} onChange={(event) => updateValue('birthYear', event.target.value)} onBlur={() => markTouched('birthDate')} className="app-input" required aria-required="true" aria-invalid={Boolean(displayedError('birthDate'))}><option value="">Year</option>{Array.from({ length: 8 }, (_, index) => currentYear - index).map((year) => <option key={year} value={year}>{year}</option>)}</select></div><span id="profile-birth-help" className="context-field-help">Their age shapes the ideas Cache suggests. Cache is for ages 1 through 6 right now.</span><FieldError id="profile-birth-error" message={displayedError('birthDate')} /></fieldset>
        </div>
      </FormSection>
      <FormSection eyebrow="Your day to day" title="What life looks like right now" description="The more Cache knows about an ordinary day, the better its ideas fit your family.">
        <div className="space-y-5">
          <label className="context-form-label block" htmlFor="profile-routines">What are their usual routines? <span aria-hidden="true" className="text-terracotta">*</span><textarea ref={routinesRef} id="profile-routines" value={values.routines} onChange={(event) => updateValue('routines', event.target.value)} onBlur={() => markTouched('routines')} className="app-input mt-2 min-h-28 resize-y" placeholder="Sleep, meals, preschool, transitions…" maxLength={1200} required aria-required="true" aria-invalid={Boolean(displayedError('routines'))} aria-describedby={describedBy('profile-routines-count', 'profile-routines-error', displayedError('routines'))} /><CharacterCount current={values.routines.length} maximum={1200} /><FieldError id="profile-routines-error" message={displayedError('routines')} /></label>
          <label className="context-form-label block" htmlFor="profile-challenges">What feels challenging right now? <span aria-hidden="true" className="text-terracotta">*</span><textarea ref={challengesRef} id="profile-challenges" value={values.challenges} onChange={(event) => updateValue('challenges', event.target.value)} onBlur={() => markTouched('challenges')} className="app-input mt-2 min-h-28 resize-y" placeholder="Bedtime, big feelings, separation…" maxLength={1200} required aria-required="true" aria-invalid={Boolean(displayedError('challenges'))} aria-describedby={describedBy('profile-challenges-count', 'profile-challenges-error', displayedError('challenges'))} /><CharacterCount current={values.challenges.length} maximum={1200} /><FieldError id="profile-challenges-error" message={displayedError('challenges')} /></label>
          <label className="context-form-label block" htmlFor="profile-tried">What have you already tried?<textarea id="profile-tried" value={values.alreadyTried} onChange={(event) => updateValue('alreadyTried', event.target.value)} className="app-input mt-2 min-h-28 resize-y" placeholder="An earlier bedtime, a sticker chart, a timer…" maxLength={1200} aria-describedby="profile-tried-count" /><CharacterCount current={values.alreadyTried.length} maximum={1200} /></label>
        </div>
      </FormSection>
      <section className="context-optional-details">
        <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOptionalDetailsOpen((open) => !open)} aria-expanded={optionalDetailsOpen} aria-controls="optional-profile-details"><span><span className="block text-sm font-semibold text-ink">Optional details</span><span className="mt-0.5 block text-sm text-ink/60">Anything else you’d like Cache to know.</span></span><ChevronDown className={`size-5 shrink-0 text-sage transition ${optionalDetailsOpen ? 'rotate-180' : ''}`} /></button>
        {optionalDetailsOpen && <div id="optional-profile-details" className="mt-5 space-y-5 border-t border-ink/10 pt-5"><label className="context-form-label block" htmlFor="profile-pronouns">Pronouns <span className="font-normal text-ink/50">(optional)</span><input id="profile-pronouns" value={values.pronouns} onChange={(event) => updateValue('pronouns', event.target.value)} className="app-input mt-2" placeholder="they/them" maxLength={40} /><span className="context-field-help">Only if they are useful for how Cache refers to your child.</span></label><label className="context-form-label block" htmlFor="profile-notes">Anything else Cache should know? <span className="font-normal text-ink/50">(optional)</span><textarea id="profile-notes" value={values.parentNotes} onChange={(event) => updateValue('parentNotes', event.target.value)} className="app-input mt-2 min-h-28 resize-y" placeholder="Temperament, family context, anything else…" maxLength={2000} aria-describedby="profile-notes-count" /><CharacterCount current={values.parentNotes.length} maximum={2000} /></label></div>}
      </section>
      {saveError && <div className="context-error-summary" role="alert"><AlertCircle className="mt-0.5 size-4 shrink-0" /><span>{saveError}</span></div>}
      <div className="context-form-actions"><div><button disabled={saving} className="app-button">{saving ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}{saving ? 'Saving context…' : initialProfile ? 'Save context' : 'Start with Cache'}</button>{onCancel && <button type="button" onClick={onCancel} disabled={saving} className="ml-1 rounded-xl px-4 py-3 text-sm font-semibold text-ink/70 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta">Cancel</button>}</div><p className="mt-2 text-xs leading-relaxed text-ink/50">You can change any of this later.</p></div>
    </form>
  );
}

interface ContextPanelProps {
  profile: ChildProfile;
  onEdit: () => void;
  editButtonRef?: RefObject<HTMLButtonElement | null>;
  // The mobile sheet shows the child's name in its own header.
  showHeader?: boolean;
  children?: ReactNode;
}

type DrawerTab = 'about' | 'notes' | 'guides' | 'family';

const DRAWER_TABS: { id: DrawerTab; label: string }[] = [
  { id: 'about', label: 'About' },
  { id: 'notes', label: 'Notes' },
  { id: 'guides', label: 'Guides' },
  { id: 'family', label: 'Family' },
];

function ChildAvatar({ nickname, size = 'md' }: { nickname: string; size?: 'sm' | 'md' }) {
  return <span className={`grid shrink-0 place-items-center rounded-full bg-sage/25 font-serif text-moss ${size === 'sm' ? 'size-9 text-[17px]' : 'size-11 text-xl'}`} aria-hidden="true">{nickname.trim().charAt(0).toUpperCase() || '?'}</span>;
}

function ContextPanel({ profile, onEdit, editButtonRef, showHeader = true, children }: ContextPanelProps) {
  return <>
    {showHeader && <div className="flex items-center gap-3">
      <ChildAvatar nickname={profile.nickname} />
      <div className="min-w-0"><h2 className="truncate font-serif text-[22px] leading-tight">{profile.nickname}</h2><p className="mt-0.5 text-[13px] text-ink/65">{ageLabel(profile)}{profile.pronouns ? `, ${profile.pronouns}` : ''}</p></div>
    </div>}
    <p className={`${showHeader ? 'mt-4' : ''} text-[13px] leading-relaxed text-ink/70`}>Cache keeps this in mind every time you talk.</p>
    <dl className="mt-3 space-y-3 text-[13px] leading-relaxed">
      <div><dt className="font-semibold text-ink">Routines</dt><dd className="mt-0.5 text-ink/70">{profile.routines}</dd></div>
      <div><dt className="font-semibold text-ink">Right now</dt><dd className="mt-0.5 text-ink/70">{profile.challenges}</dd></div>
      {profile.parent_notes && <div><dt className="font-semibold text-ink">Other notes</dt><dd className="mt-0.5 whitespace-pre-line text-ink/70">{profile.parent_notes}</dd></div>}
    </dl>
    <p className="mt-3 text-xs text-ink/60">{profileUpdatedLabel(profile.updated_at)}</p>
    <button ref={editButtonRef} onClick={onEdit} className="mt-2 flex min-h-11 items-center gap-2 rounded-lg px-1 text-[13px] font-semibold text-moss transition hover:bg-sage/10 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay"><Pencil className="size-4" />Edit saved context</button>
    {children}
  </>;
}

interface AccountPanelProps {
  exporting: boolean;
  deleting: boolean;
  deleteConfirmation: string;
  onExport: () => void;
  onDeleteConfirmationChange: (value: string) => void;
  onDelete: () => void;
}

function AccountPanel({ exporting, deleting, deleteConfirmation, onExport, onDeleteConfirmationChange, onDelete }: AccountPanelProps) {
  return <>
    <p className="app-eyebrow">Your account</p>
    <h2 className="mt-2 font-serif text-2xl">Data and privacy</h2>
    <p className="mt-3 text-sm leading-relaxed text-ink/70">Download your saved context and chat history, or permanently delete your Cache account and application data.</p>
    <p className="mt-3 text-sm leading-relaxed text-ink/70">Questions? Email <a className="underline underline-offset-2 hover:text-ink" href="mailto:hello@meetcache.com">hello@meetcache.com</a>.</p>
    <button type="button" onClick={onExport} disabled={exporting || deleting} className="app-button mt-6">{exporting ? <Loader2 className="size-4 animate-spin" /> : null}{exporting ? 'Preparing download…' : 'Download my data'}</button>
    <div className="mt-8 border-t border-red-700/20 pt-6">
      <h3 className="font-serif text-xl text-red-800">Delete account</h3>
      <p className="mt-2 text-sm leading-relaxed text-ink/70">This immediately removes your Cache account, saved child context, and conversation history. If you share Cache with a partner, your child’s profile and saved memories stay with them. Provider backups follow their normal retention lifecycle.</p>
      <label className="mt-4 block text-sm font-medium text-ink" htmlFor="delete-confirmation">Type DELETE to confirm<input id="delete-confirmation" className="app-input mt-2" value={deleteConfirmation} onChange={(event) => onDeleteConfirmationChange(event.target.value)} autoComplete="off" /></label>
      <button type="button" onClick={onDelete} disabled={deleting || deleteConfirmation !== 'DELETE'} className="mt-4 rounded-xl bg-red-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">{deleting ? 'Deleting account…' : 'Delete my account and data'}</button>
    </div>
  </>;
}

const DEFAULT_MEMORY_LIMIT = 12;

// The Supabase "Before User Created" hook rejects emails that are not approved on the waitlist.
const PARTNER_INVITE_STORAGE_KEY = 'cache-partner-invite';

// A partner invite link opens /app?invite=<token>. The token is kept in this browser
// across the email sign-in (the magic link opens /app without it) and removed from the
// address bar so it is not shared or recorded.
export function capturePartnerInvite() {
  try {
    const url = new URL(window.location.href);
    const token = url.searchParams.get('invite');
    if (token) {
      window.localStorage.setItem(PARTNER_INVITE_STORAGE_KEY, token.slice(0, 100));
      url.searchParams.delete('invite');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    }
    return window.localStorage.getItem(PARTNER_INVITE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function clearPartnerInvite() {
  try { window.localStorage.removeItem(PARTNER_INVITE_STORAGE_KEY); } catch { /* storage unavailable */ }
}

// Stripe Checkout and the billing portal send the parent back to /app?billing=<result>.
// The result is read once and removed from the address bar.
export function captureBillingReturn() {
  try {
    const url = new URL(window.location.href);
    const result = url.searchParams.get('billing');
    if (!result) return null;
    url.searchParams.delete('billing');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    return result === 'success' || result === 'portal' || result === 'cancelled' ? result : null;
  } catch {
    return null;
  }
}

export function isInviteOnlyError(error: { status?: number; message?: string }) {
  return error.status === 403 || /invite-only/i.test(error.message ?? '');
}

export default function CacheApp() {
  const [appState, setAppState] = useState<AppState>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<ChildProfile | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [memorySuggestions, setMemorySuggestions] = useState<Record<string, MemorySuggestion[]>>({});
  const [memories, setMemories] = useState<ChildMemory[]>([]);
  const [memoryLimit, setMemoryLimit] = useState(DEFAULT_MEMORY_LIMIT);
  const [memoriesLoading, setMemoriesLoading] = useState(false);
  const [memoriesError, setMemoriesError] = useState('');
  const [drawerFocusMemories, setDrawerFocusMemories] = useState(false);
  const desktopMemoryHeadingRef = useRef<HTMLHeadingElement>(null);
  const mobileMemoryHeadingRef = useRef<HTMLHeadingElement>(null);
  // Invite emails link to /app?email=... so the sign-in field is already filled in.
  const [email, setEmail] = useState(() => {
    try { return new URLSearchParams(window.location.search).get('email')?.trim().slice(0, 320) ?? ''; } catch { return ''; }
  });
  const [notice, setNotice] = useState('');
  const [pendingInvite] = useState(() => capturePartnerInvite());
  const [billingReturn, setBillingReturn] = useState(() => captureBillingReturn());
  const [upgradeOffered, setUpgradeOffered] = useState(false);
  const [household, setHousehold] = useState<Household | null>(null);
  const [householdLoading, setHouseholdLoading] = useState(false);
  const [householdError, setHouseholdError] = useState('');
  const [inviteChoice, setInviteChoice] = useState<{ token: string; message: string } | null>(null);
  const [familyNotice, setFamilyNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [signInResult, setSignInResult] = useState<'idle' | 'sending' | 'sent' | 'invite-only' | 'error'>('idle');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const stopControllerRef = useRef<AbortController | null>(null);
  const restoredDraftKeyRef = useRef<string | null>(null);
  const coarsePointer = useMediaQuery('(pointer: coarse)');
  // Wide screens show the saved notes a reply used in a margin beside it.
  const wideConversation = useMediaQuery('(min-width: 1280px)');
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('about');
  const [aboutOpen, setAboutOpen] = useState(false);
  const loadedUserIdRef = useRef<string | null>(null);
  const [streamingReply, setStreamingReply] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState('');
  const [accountNotice, setAccountNotice] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const accountDeletedRef = useRef(false);
  const [failedChatRequest, setFailedChatRequest] = useState<FailedChatRequest | null>(null);
  const [resumeChatRequest, setResumeChatRequest] = useState<FailedChatRequest | null>(null);
  const sendLock = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesListRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const contextDrawerRef = useRef<HTMLElement>(null);
  const accountDialogRef = useRef<HTMLElement>(null);
  const accountCloseButtonRef = useRef<HTMLButtonElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const editDialogRef = useRef<HTMLElement>(null);
  const editCloseButtonRef = useRef<HTMLButtonElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const isNearLatestRef = useRef(true);
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const [hasUnreadMessages, setHasUnreadMessages] = useState(false);
  const [hasEarlierMessages, setHasEarlierMessages] = useState(false);
  const [loadingEarlierMessages, setLoadingEarlierMessages] = useState(false);
  const [earlierMessagesError, setEarlierMessagesError] = useState(false);
  // Set while older messages are prepended, so the list keeps the parent's place.
  const prependScrollRef = useRef<{ height: number; top: number } | null>(null);

  const closeContext = useCallback(() => setContextOpen(false), []);
  const closeAccount = useCallback(() => {
    setAccountOpen(false);
    setBillingReturn(null);
    setDeleteConfirmation('');
    setAccountNotice(null);
  }, []);
  const closeEditing = useCallback(() => setEditing(false), []);

  const setPendingSuggestions = (suggestions: MemorySuggestion[]) => {
    setMemorySuggestions(() => suggestions.reduce<Record<string, MemorySuggestion[]>>((grouped, suggestion) => {
      (grouped[suggestion.assistant_message_id] ??= []).push(suggestion);
      return grouped;
    }, {}));
  };

  const loadMemorySuggestions = async (conversationId: string, accessToken: string) => {
    try {
      const response = await fetch(`/api/memory-suggestions?conversationId=${encodeURIComponent(conversationId)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) return;
      const body = await response.json() as { suggestions?: MemorySuggestion[] };
      setPendingSuggestions(body.suggestions ?? []);
    } catch {
      // Suggestions are intentionally non-blocking.
    }
  };

  // Product measurement is fire-and-forget: it never blocks or breaks the parent experience.
  const recordProductEvent = (eventName: 'app_session_started' | 'memory_manager_opened' | 'memory_use_disclosure_opened', subjectId: string, accessToken = session?.access_token, clientEventId: string = crypto.randomUUID()) => {
    if (!accessToken) return;
    void fetch('/api/product-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ eventName, subjectId, clientEventId }),
    }).catch(() => undefined);
  };

  // One session event per browser tab, even when auth refreshes reload the account.
  const recordAppSession = (profileId: string, accessToken: string) => {
    try {
      const storageKey = 'cache-app-session-event-id';
      const existingId = window.sessionStorage.getItem(storageKey);
      const eventId = existingId ?? crypto.randomUUID();
      if (!existingId) window.sessionStorage.setItem(storageKey, eventId);
      recordProductEvent('app_session_started', profileId, accessToken, eventId);
    } catch {
      recordProductEvent('app_session_started', profileId, accessToken);
    }
  };

  const loadMemories = async (accessToken: string) => {
    setMemoriesLoading(true);
    setMemoriesError('');
    try {
      const response = await fetch('/api/memories', { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error('Cache could not load saved memories right now.');
      const body = await response.json() as { memories?: ChildMemory[]; limit?: number };
      setMemories(body.memories ?? []);
      setMemoryLimit(body.limit ?? DEFAULT_MEMORY_LIMIT);
    } catch {
      setMemoriesError('Cache could not load saved memories right now.');
    } finally {
      setMemoriesLoading(false);
    }
  };

  const loadHousehold = async (accessToken: string) => {
    setHouseholdLoading(true);
    setHouseholdError('');
    try {
      const response = await fetch('/api/household', { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error('Cache could not load your family right now.');
      const body = await response.json() as { household?: Household | null };
      setHousehold(body.household ?? null);
    } catch {
      setHouseholdError('Cache could not load your family right now.');
    } finally {
      setHouseholdLoading(false);
    }
  };

  const invitePartner = async (partnerEmail: string): Promise<InviteResult> => {
    if (!session) return { error: 'Please sign in again to invite your partner.' };
    try {
      const response = await fetch('/api/household/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ email: partnerEmail }),
      });
      if (!response.ok) return { error: (await readError(response, 'Cache could not send the invite right now.')).message };
      const body = await response.json() as { invite: Household['invite']; inviteUrl: string; emailSent: boolean };
      setHousehold((current) => current ? { ...current, invite: body.invite } : current);
      return { inviteUrl: body.inviteUrl, emailSent: body.emailSent };
    } catch {
      return { error: 'Cache could not send the invite right now.' };
    }
  };

  const cancelPartnerInvite = async () => {
    if (!session) return 'Please sign in again to cancel the invite.';
    try {
      const response = await fetch('/api/household/invites', { method: 'DELETE', headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!response.ok) return (await readError(response, 'Cache could not cancel the invite right now.')).message;
      setHousehold((current) => current ? { ...current, invite: null } : current);
      return null;
    } catch {
      return 'Cache could not cancel the invite right now.';
    }
  };

  const removePartner = async (memberId: string) => {
    if (!session) return 'Please sign in again to change your family.';
    try {
      const response = await fetch(`/api/household/members/${memberId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.access_token}` } });
      if (!response.ok) return (await readError(response, 'Cache could not remove them right now.')).message;
      setHousehold((current) => current ? { ...current, members: current.members.filter((member) => member.id !== memberId) } : current);
      return null;
    } catch {
      return 'Cache could not remove them right now.';
    }
  };

  // Returns null once joined, or the server's reason it could not join.
  const acceptPartnerInvite = async (token: string, accessToken: string, replaceOwnFamily: boolean) => {
    try {
      const response = await fetch('/api/household/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ token, replaceOwnFamily }),
      });
      if (response.ok) return null;
      return readError(response, 'Cache could not accept the invite right now.');
    } catch {
      return { message: 'Cache could not accept the invite right now.', code: undefined };
    }
  };

  const joinedFamilyNotice = { tone: 'success' as const, message: 'You joined your partner’s family. You now share the same profile and saved memories; your chats stay private.' };

  const joinPartnerFamily = async () => {
    if (!session || !inviteChoice) return;
    const failure = await acceptPartnerInvite(inviteChoice.token, session.access_token, true);
    clearPartnerInvite();
    setInviteChoice(null);
    setFamilyNotice(failure ? { tone: 'error', message: failure.message } : joinedFamilyNotice);
    if (!failure) {
      setMessages([]);
      setMemorySuggestions({});
      setHasEarlierMessages(false);
      await loadAccount(session);
    }
  };

  const keepOwnFamily = () => {
    clearPartnerInvite();
    setInviteChoice(null);
  };

  const readError = async (response: Response, fallback: string) => {
    try {
      const body = await response.json() as { error?: string; code?: string };
      return { message: body.error ?? fallback, code: body.code };
    } catch {
      return { message: fallback, code: undefined };
    }
  };

  const updateMemory = async (memoryId: string, content: string) => {
    if (!session) return 'Please sign in again to update this memory.';
    try {
      const response = await fetch(`/api/memories/${memoryId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ content }),
      });
      if (!response.ok) return (await readError(response, 'Cache could not update that memory right now.')).message;
      const body = await response.json() as { memory: ChildMemory };
      setMemories((current) => current.map((memory) => memory.id === memoryId ? body.memory : memory));
      return null;
    } catch {
      return 'Cache could not update that memory right now.';
    }
  };

  const deleteMemory = async (memoryId: string) => {
    if (!session) return 'Please sign in again to remove this memory.';
    try {
      const response = await fetch(`/api/memories/${memoryId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      // A 404 means it is already gone, which is what the parent asked for.
      if (!response.ok && response.status !== 404) return (await readError(response, 'Cache could not remove that memory right now.')).message;
      setMemories((current) => current.filter((memory) => memory.id !== memoryId));
      return null;
    } catch {
      return 'Cache could not remove that memory right now.';
    }
  };

  const openContextDrawer = (focusMemories: boolean) => {
    setDrawerFocusMemories(focusMemories);
    setDrawerTab(focusMemories ? 'notes' : 'about');
    setContextOpen(true);
    if (profile) recordProductEvent('memory_manager_opened', profile.id);
  };

  // The desktop sidebar is always visible; on smaller screens the memories live in the context drawer.
  const openMemoryManager = () => {
    const isDesktop = typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 1024px)').matches;
    if (!isDesktop) {
      openContextDrawer(true);
      return;
    }
    if (profile) recordProductEvent('memory_manager_opened', profile.id);
    desktopMemoryHeadingRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    desktopMemoryHeadingRef.current?.focus();
  };

  const loadAccount = async (activeSession: Session) => {
    setAppState('loading');
    const inviteToken = pendingInvite ? capturePartnerInvite() : null;
    if (inviteToken) {
      const failure = await acceptPartnerInvite(inviteToken, activeSession.access_token, false);
      if (failure?.code === 'has_own_family') {
        setInviteChoice({ token: inviteToken, message: failure.message });
      } else {
        clearPartnerInvite();
        setFamilyNotice(failure ? { tone: 'error', message: failure.message } : joinedFamilyNotice);
      }
    }
    const { data: profileData, error: profileError } = await supabase.from('child_profiles').select().maybeSingle();
    if (profileError) { setNotice('We could not load your Cache profile. Please refresh and try again.'); setAppState('error'); return; }
    if (!profileData) { setProfile(null); setAppState('onboarding'); return; }
    const savedProfile = profileData as ChildProfile;
    setProfile(savedProfile);
    recordAppSession(savedProfile.id, activeSession.access_token);
    void loadMemories(activeSession.access_token);
    void loadHousehold(activeSession.access_token);
    const { data: conversationData, error: conversationError } = await supabase.from('conversations').select().eq('child_profile_id', savedProfile.id).maybeSingle();
    if (conversationError) { setNotice('We could not load your conversation. Please refresh and try again.'); setAppState('error'); return; }
    let activeConversation = conversationData as Conversation | null;
    if (!activeConversation) {
      const { data: createdConversation, error: createConversationError } = await supabase.from('conversations').insert({ child_profile_id: savedProfile.id }).select().single();
      if (createConversationError || !createdConversation) { setNotice('We could not prepare your conversation. Please refresh and try again.'); setAppState('error'); return; }
      activeConversation = createdConversation as Conversation;
    }
    setConversation(activeConversation);
    const latestPage = await fetchMessagePage(activeConversation.id, activeSession.user.id);
    if (latestPage.error) { setNotice('We could not load earlier messages.'); }
    const messagesWithMemoryUses = latestPage.messages;
    setMessages(messagesWithMemoryUses);
    setHasEarlierMessages(latestPage.hasEarlier);
    void loadMemorySuggestions(activeConversation.id, activeSession.access_token);
    const incompleteMessage = [...messagesWithMemoryUses].reverse().find((message) => message.role === 'parent'
      && message.client_request_id
      && (message.response_status === 'pending' || message.response_status === 'failed'));
    if (incompleteMessage?.client_request_id) {
      const unfinishedRequest = { content: incompleteMessage.content, clientRequestId: incompleteMessage.client_request_id };
      const startedAt = new Date(incompleteMessage.processing_started_at ?? incompleteMessage.created_at).getTime();
      // A reply started recently is probably still being written (the page was reloaded
      // mid-reply), so pick it back up. Re-sending reuses the request ID and is never
      // sent twice. Failed or long-abandoned replies wait for the parent to retry.
      if (incompleteMessage.response_status === 'pending' && Date.now() - startedAt < CHAT_REQUEST_TIMEOUT_MS) {
        setResumeChatRequest(unfinishedRequest);
      } else {
        setFailedChatRequest(unfinishedRequest);
        setNotice('Cache didn’t finish replying to your last message. Tap Try again. It won’t be sent twice.');
      }
    }
    setAppState('ready');
  };

  // Back from Stripe: open Account so the parent sees their plan refresh.
  useEffect(() => {
    if (!billingReturn || appState !== 'ready') return;
    if (billingReturn === 'success') setFamilyNotice({ tone: 'success', message: 'Welcome to the Family plan. Both of you now have unlimited chat.' });
    if (billingReturn !== 'cancelled') setAccountOpen(true);
    if (billingReturn === 'cancelled') setBillingReturn(null);
  }, [billingReturn, appState]);

  useEffect(() => {
    if (!resumeChatRequest || !session || appState !== 'ready') return;
    setResumeChatRequest(null);
    void sendChatMessage(resumeChatRequest.content, resumeChatRequest.clientRequestId, false);
  }, [resumeChatRequest, session, appState]);

  useEffect(() => {
    // Supabase re-announces the session on token refreshes and when the tab regains
    // focus. Reloading the account then would treat an in-flight reply as unfinished
    // and replace the optimistic message, so load once per signed-in user.
    const loadAccountOnce = (activeSession: Session) => {
      if (loadedUserIdRef.current === activeSession.user.id) return;
      loadedUserIdRef.current = activeSession.user.id;
      void loadAccount(activeSession);
    };
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) loadAccountOnce(data.session); else setAppState('signed-out');
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      if (nextSession) loadAccountOnce(nextSession);
      else {
        loadedUserIdRef.current = null;
        clearChatDrafts();
        restoredDraftKeyRef.current = null;
        setDraft('');
        setProfile(null); setMessages([]); setMemorySuggestions({}); setMemories([]); setHousehold(null);
        setAppState(accountDeletedRef.current ? 'deleted' : 'signed-out');
      }
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  useLayoutEffect(() => {
    const element = messagesListRef.current;
    const previous = prependScrollRef.current;
    if (!element || !previous) return;
    element.scrollTop = element.scrollHeight - previous.height + previous.top;
  }, [messages]);

  useEffect(() => {
    if (prependScrollRef.current) {
      prependScrollRef.current = null;
      return;
    }
    if (isNearLatestRef.current) {
      messagesEndRef.current?.scrollIntoView({ block: 'end', behavior: sending && streamingReply === null ? 'smooth' : 'auto' });
    } else if (messages.length > 0) {
      setHasUnreadMessages(true);
    }
  }, [messages.length, sending, streamingReply]);

  // Memory suggestions, used-note chips and late font loads all grow the conversation after the
  // message-count scroll above has run. Keep a reader who was at the latest message pinned there.
  useEffect(() => {
    const content = messagesContentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    let previousHeight = content.offsetHeight;
    const observer = new ResizeObserver(() => {
      const height = content.offsetHeight;
      const grew = height > previousHeight;
      previousHeight = height;
      if (grew && isNearLatestRef.current && !prependScrollRef.current) messagesEndRef.current?.scrollIntoView({ block: 'end' });
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [appState]);

  const draftStorageKey = session && profile ? `${CHAT_DRAFT_STORAGE_PREFIX}${session.user.id}:${profile.id}` : null;
  useEffect(() => {
    if (!draftStorageKey || appState !== 'ready') return;
    if (restoredDraftKeyRef.current !== draftStorageKey) {
      // Restore first; saving the still-empty composer now would erase the draft.
      restoredDraftKeyRef.current = draftStorageKey;
      const savedDraft = readChatDraft(draftStorageKey);
      if (savedDraft) setDraft((current) => current.trim() ? current : savedDraft);
      return;
    }
    writeChatDraft(draftStorageKey, draft);
  }, [draftStorageKey, appState, draft]);

  useModalFocus(contextOpen, contextDrawerRef, closeContext, drawerFocusMemories ? mobileMemoryHeadingRef : undefined);
  useModalFocus(accountOpen, accountDialogRef, closeAccount, accountCloseButtonRef, accountButtonRef);
  useModalFocus(editing, editDialogRef, closeEditing, editCloseButtonRef, editButtonRef);

  const requestMagicLink = async (event: FormEvent) => {
    event.preventDefault(); setNotice(''); setSignInResult('sending');
    const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${window.location.origin}/app` } });
    if (!error) setSignInResult('sent');
    else setSignInResult(isInviteOnlyError(error) ? 'invite-only' : 'error');
  };

  const completeProfile = async (savedProfile: ChildProfile) => {
    setProfile(savedProfile);
    const { data, error } = await supabase.from('conversations').insert({ child_profile_id: savedProfile.id }).select().single();
    if (error || !data) { setNotice('Your profile was saved, but we could not start the conversation. Please refresh and try again.'); setAppState('error'); return; }
    setConversation(data as Conversation); setMessages([]); setAppState('ready');
  };

  const requestChatResponse = async (content: string, clientRequestId: string, onDelta: (text: string | null) => void, stopSignal: AbortSignal) => {
    const startedAt = Date.now();
    let lastRequestId: string | undefined;
    while (Date.now() - startedAt < CHAT_REQUEST_TIMEOUT_MS) {
      if (stopSignal.aborted) throw new ChatStoppedError();
      let response: Response;
      const controller = new AbortController();
      // The stop signal lives only as long as this message, so the listener needs no cleanup.
      stopSignal.addEventListener('abort', () => controller.abort(), { once: true });
      const remainingTime = CHAT_REQUEST_TIMEOUT_MS - (Date.now() - startedAt);
      const abortTimer = window.setTimeout(
        () => controller.abort(),
        Math.min(CHAT_ATTEMPT_TIMEOUT_MS, remainingTime),
      );
      try {
        response = await fetch('/api/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream, application/json',
            Authorization: `Bearer ${session?.access_token ?? ''}`,
          },
          body: JSON.stringify({ message: content, clientRequestId }),
          signal: controller.signal,
        });
      } catch {
        if (stopSignal.aborted) throw new ChatStoppedError();
        await wait(CHAT_POLL_INTERVAL_MS, stopSignal);
        continue;
      } finally {
        window.clearTimeout(abortTimer);
      }

      lastRequestId = response.headers.get('X-Request-ID') ?? undefined;
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.includes('text/event-stream') && response.body) {
        const streamTimer = window.setTimeout(
          () => controller.abort(),
          Math.max(0, CHAT_REQUEST_TIMEOUT_MS - (Date.now() - startedAt)),
        );
        let outcome: ChatStreamOutcome = { type: 'incomplete' };
        try {
          outcome = await readChatStream(response.body, onDelta);
        } catch {
          // A dropped connection retries below with the same request ID.
        } finally {
          window.clearTimeout(streamTimer);
        }
        if (outcome.type === 'done') return outcome.body;
        if (stopSignal.aborted) throw new ChatStoppedError();
        if (outcome.type === 'error') throw new ChatRequestError(outcome.error, outcome.requestId ?? lastRequestId);
        onDelta(null);
        await wait(CHAT_POLL_INTERVAL_MS, stopSignal);
        continue;
      }
      let body: ChatResponseBody = {};
      if (contentType.includes('application/json')) {
        try {
          body = await response.json() as typeof body;
        } catch {
          if (stopSignal.aborted) throw new ChatStoppedError();
          throw new ChatRequestError('Something went wrong on our end. Your message is still here. Try again.', lastRequestId);
        }
      }

      if (response.status === 202 && body.status === 'processing') {
        await wait(CHAT_POLL_INTERVAL_MS, stopSignal);
        continue;
      }
      if (response.status === 429 && body.code === 'free_limit_reached') {
        throw new ChatRequestError(body.error ?? 'You’ve used today’s free messages.', undefined, body.code);
      }
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('Retry-After'));
        const serverMessage = body.error ?? 'Cache needs a short pause.';
        const minutes = Number.isFinite(retryAfter) && retryAfter > 0 ? Math.ceil(retryAfter / 60) : 0;
        const readableDelay = !/tomorrow/i.test(serverMessage) && minutes > 0
          ? ` Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`
          : '';
        throw new ChatRequestError(`${serverMessage}${readableDelay}`, lastRequestId);
      }
      if (!response.ok || !body.message || !body.parentMessage) {
        throw new ChatRequestError(body.error ?? 'Cache could not respond right now. Please try again.', lastRequestId);
      }
      return body;
    }
    throw new ChatRequestError('This is taking longer than usual. Tap Try again. Your message won’t be sent twice.', lastRequestId);
  };

  const requestMemorySuggestions = async (assistantMessageId: string) => {
    if (!session) return;
    try {
      const response = await fetch('/api/memory-suggestions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ assistantMessageId }),
      });
      if (!response.ok) return;
      const body = await response.json() as { suggestions?: MemorySuggestion[] };
      const suggestions = body.suggestions ?? [];
      if (!suggestions.length) return;
      setMemorySuggestions((current) => ({ ...current, [assistantMessageId]: suggestions }));
    } catch {
      // Suggestions are intentionally non-blocking.
    }
  };

  const resolveMemorySuggestion = async (suggestion: MemorySuggestion, action: 'accept' | 'reject', content?: string): Promise<SuggestionResolveError | null> => {
    if (!session) return { message: 'Please sign in again to save this memory.', limitReached: false };
    try {
      const response = await fetch(`/api/memory-suggestions/${suggestion.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ action, ...(content !== undefined ? { content } : {}) }),
      });
      if (!response.ok) {
        // Keep the suggestion so the parent can retry, or make room and save it.
        const { message, code } = await readError(response, 'Cache could not save that memory right now.');
        return { message, limitReached: code === 'memory_limit_reached' };
      }
      setMemorySuggestions((current) => {
        const remaining = (current[suggestion.assistant_message_id] ?? []).filter((item) => item.id !== suggestion.id);
        return { ...current, [suggestion.assistant_message_id]: remaining };
      });
      if (action === 'accept') void loadMemories(session.access_token);
      return null;
    } catch {
      return { message: 'Cache could not save that memory right now.', limitReached: false };
    }
  };

  const placeChatReply = (body: ChatResponseBody, pendingMessageId: string) => {
    setMessages((current) => {
      // A retry after a reload finds the saved parent message instead of the optimistic one.
      const replaced = new Set([pendingMessageId, body.parentMessage!.id, body.message!.id]);
      const parentIndex = current.findIndex((message) => replaced.has(message.id));
      const remaining = current.filter((message) => !replaced.has(message.id));
      if (parentIndex === -1) return [...remaining, body.parentMessage!, body.message!];
      return [...remaining.slice(0, parentIndex), body.parentMessage!, body.message!, ...remaining.slice(parentIndex)];
    });
  };

  // Asks the server to drop a stopped message. Returns the saved reply if it had
  // already finished, 'cancelled' when the message is gone, or null on failure.
  const cancelChatRequest = async (clientRequestId: string): Promise<ChatResponseBody | 'cancelled' | null> => {
    try {
      const response = await fetch('/api/chat/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ clientRequestId }),
      });
      if (!response.ok) return null;
      const body = await response.json() as ChatResponseBody;
      if (body.status === 'cancelled') return 'cancelled';
      if (body.status === 'completed' && body.parentMessage && body.message) return body;
      return null;
    } catch {
      return null;
    }
  };

  const stopReply = () => {
    if (!stopControllerRef.current || stopControllerRef.current.signal.aborted) return;
    setStopping(true);
    setStreamingReply(null);
    stopControllerRef.current.abort();
  };

  const sendChatMessage = async (content: string, clientRequestId: string, showOptimisticMessage: boolean) => {
    if (!session || sendLock.current) return false;
    const pendingMessageId = `pending-${clientRequestId}`;
    const stopController = new AbortController();
    stopControllerRef.current = stopController;
    sendLock.current = true;
    setSending(true); setNotice(''); setFailedChatRequest(null); setUpgradeOffered(false);
    if (showOptimisticMessage) {
      setMessages((current) => [...current, {
        id: pendingMessageId,
        conversation_id: conversation?.id ?? '',
        user_id: session.user.id,
        role: 'parent',
        content,
        created_at: new Date().toISOString(),
      }]);
    }
    try {
      const body = await requestChatResponse(content, clientRequestId, (text) => {
        if (stopController.signal.aborted) return;
        setStreamingReply((current) => (text === null ? null : (current ?? '') + text));
      }, stopController.signal);
      placeChatReply(body, pendingMessageId);
      if (body.message?.memory_suggestion_eligible) void requestMemorySuggestions(body.message.id);
      return true;
    } catch (error) {
      if (error instanceof ChatStoppedError) {
        const cancelled = await cancelChatRequest(clientRequestId);
        if (cancelled === 'cancelled') {
          // The message is gone, so it goes back into the composer to rephrase.
          setMessages((current) => current.filter((message) => message.id !== pendingMessageId && message.client_request_id !== clientRequestId));
          setDraft((current) => current.trim() ? current : content);
          messageInputRef.current?.focus();
          return false;
        }
        if (cancelled) {
          // Cache had already finished, so the reply is shown rather than lost.
          placeChatReply(cancelled, pendingMessageId);
          return true;
        }
        setFailedChatRequest({ content, clientRequestId });
        setNotice('Cache couldn’t stop that reply. Tap Try again to see it. Your message won’t be sent twice.');
        return false;
      }
      if (error instanceof ChatRequestError && error.code === 'free_limit_reached') {
        // The message didn't go through, so it goes back into the composer for later.
        setMessages((current) => current.filter((message) => message.id !== pendingMessageId));
        setDraft((current) => current.trim() ? current : content);
        setUpgradeOffered(true);
        setNotice(error.message);
        return false;
      }
      setFailedChatRequest({ content, clientRequestId });
      const requestId = error instanceof ChatRequestError ? error.requestId : undefined;
      setNotice(`${error instanceof Error ? error.message : 'Cache could not respond just now. Your message is still here. Please try again.'}${requestId ? `\nIf this keeps happening, email hello@meetcache.com with this code: ${requestId}` : ''}`);
      return false;
    } finally {
      if (stopControllerRef.current === stopController) stopControllerRef.current = null;
      sendLock.current = false; setSending(false); setStopping(false); setStreamingReply(null);
    }
  };

  const downloadData = async () => {
    if (!session || exporting || deleting) return;
    setExporting(true);
    setAccountNotice(null);
    try {
      const response = await fetch('/api/account/export', { headers: { Authorization: `Bearer ${session.access_token}` } });
      if (response.status === 404) {
        throw new Error('Downloads aren’t available right now. Please try again in a little while.');
      }
      if (!response.ok) throw new Error('Cache could not prepare your download right now.');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cache-data-export.json';
      link.click();
      URL.revokeObjectURL(url);
      setAccountNotice({ tone: 'success', message: 'Your Cache data download is ready.' });
    } catch (error) {
      setAccountNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Cache could not prepare your download right now.' });
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (!session || deleteConfirmation !== 'DELETE' || deleting) return;
    setDeleting(true);
    setAccountNotice(null);
    try {
      const response = await fetch('/api/account', { method: 'DELETE', headers: { Authorization: `Bearer ${session.access_token}` } });
      if (response.status === 404) {
        throw new Error('Account deletion isn’t available right now. Please try again in a little while.');
      }
      if (!response.ok) throw new Error('Cache could not delete your account right now.');
      accountDeletedRef.current = true;
      clearChatDrafts();
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // The account is already deleted. Still show the confirmation screen.
      }
      setAccountOpen(false);
      setDeleting(false);
      setAppState('deleted');
    } catch (error) {
      setAccountNotice({ tone: 'error', message: error instanceof Error ? error.message : 'Cache could not delete your account right now.' });
      setDeleting(false);
    }
  };

  const submitDraft = () => {
    const content = draft.trim();
    if (!content || !session || sendLock.current) return;
    setDraft('');
    void sendChatMessage(content, crypto.randomUUID(), true).then((sent) => {
      if (!sent) setDraft((current) => current.trim() ? current : content);
    });
  };

  const useStarterPrompt = (prompt: string) => {
    setDraft(prompt);
    messageInputRef.current?.focus();
  };

  const loadEarlierMessages = async () => {
    const oldest = messages.find((message) => !message.id.startsWith('pending-'));
    if (!conversation || !session || !oldest || loadingEarlierMessages) return;
    setLoadingEarlierMessages(true);
    setEarlierMessagesError(false);
    const page = await fetchMessagePage(conversation.id, session.user.id, oldest.created_at);
    setLoadingEarlierMessages(false);
    if (page.error) { setEarlierMessagesError(true); return; }
    const element = messagesListRef.current;
    if (element) prependScrollRef.current = { height: element.scrollHeight, top: element.scrollTop };
    setMessages((current) => {
      const loaded = new Set(current.map((message) => message.id));
      return [...page.messages.filter((message) => !loaded.has(message.id)), ...current];
    });
    setHasEarlierMessages(page.hasEarlier);
  };

  const updateMessageScrollPosition = () => {
    const element = messagesListRef.current;
    if (!element) return;
    isNearLatestRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72;
    if (isNearLatestRef.current) setHasUnreadMessages(false);
  };

  const scrollToLatestMessage = () => {
    isNearLatestRef.current = true;
    setHasUnreadMessages(false);
    messagesEndRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  };

  const hasMessages = messages.length > 0;
  const hasPartner = Boolean(household?.members.some((member) => !member.is_me));

  if (appState === 'loading') return <main className="app-shell grid place-items-center"><Loader2 className="size-6 animate-spin text-terracotta" /></main>;
  if (appState === 'signed-out') return (
    <main className="app-shell px-4 pb-12">
      <section className="app-card max-w-lg mx-auto mt-12 md:mt-24">
        <p className="app-eyebrow">Cache for parents</p>
        <h1 className="font-serif text-4xl mt-3">Guidance that begins with the context.</h1>
        {pendingInvite
          ? <p className="mt-4 rounded-2xl border border-sage/25 bg-sage/10 p-4 text-sm leading-relaxed text-ink">Your partner invited you to share Cache. Sign in with the email address the invite was sent to, and you’ll join their family.</p>
          : <p className="mt-4 text-ink/70 leading-relaxed">Sign in with an email link to build your child’s profile and talk things through without starting over.</p>}
        {signInResult === 'invite-only' ? (
          <div role="alert" className="mt-8 rounded-2xl border border-terracotta/25 bg-terracotta/5 p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-terracotta/10 text-terracotta" aria-hidden="true"><Lock className="size-5" /></span>
              <div>
                <h2 className="font-serif text-2xl leading-tight">Cache is invite-only for now</h2>
                <p className="mt-2 text-sm leading-relaxed text-ink/75"><span className="font-semibold text-ink">{email.trim()}</span> isn’t approved yet. We’re letting parents in a few at a time from the waitlist.</p>
              </div>
            </div>
            <div className="mt-5">
              <WaitlistForm idPrefix="app-gate" heading={null} buttonLabel="Join the waitlist" initialEmail={email.trim()} supportingCopy="Already on the list? You’re all set. We’ll email you as soon as your spot opens." />
            </div>
            <button type="button" onClick={() => setSignInResult('idle')} className="mt-4 text-sm font-medium text-ink/60 underline underline-offset-2 hover:text-ink">Try a different email</button>
          </div>
        ) : (
          <>
            <form onSubmit={requestMagicLink} className="mt-8 flex flex-col sm:flex-row gap-3"><label className="sr-only" htmlFor="app-email">Email address</label><input id="app-email" className="app-input flex-1" type="email" value={email} onChange={(event) => { setEmail(event.target.value); if (signInResult === 'error') setSignInResult('idle'); }} placeholder="you@example.com" required /><button className="app-button" disabled={signInResult === 'sending'}>{signInResult === 'sending' ? <><Loader2 className="size-4 animate-spin" /> Sending…</> : <>Send sign-in link <ArrowRight className="size-4" /></>}</button></form>
            {signInResult === 'sent' && <div role="status" className="mt-4 flex items-start gap-3 rounded-2xl border border-sage/25 bg-sage/10 p-4"><Mail className="mt-0.5 size-5 shrink-0 text-sage" aria-hidden="true" /><div><p className="font-semibold text-ink">Check your email for a secure sign-in link.</p><p className="mt-1 text-sm text-ink/70">It was sent to {email.trim()}. It can take a minute, so check spam too.</p></div></div>}
            {signInResult === 'error' && <div role="alert" className="mt-4 flex items-start gap-3 rounded-2xl border border-red-700/15 bg-red-50 p-4 text-sm text-red-800"><AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" /><p>We could not send that sign-in link. Please check the address and try again.</p></div>}
          </>
        )}
        <a href="/" className="inline-block mt-7 text-sm underline text-ink/60 hover:text-ink">Back to Cache</a>
      </section>
    </main>
  );
  if (appState === 'onboarding') return <main className="app-shell min-h-dvh overflow-y-auto px-4 py-6 sm:px-6 sm:py-10"><section className="context-form-workspace mx-auto max-w-3xl"><div className="border-b border-ink/10 px-5 py-6 sm:px-8 sm:py-8"><p className="app-eyebrow">Getting started</p><h1 className="mt-3 max-w-xl font-serif text-4xl sm:text-5xl">Tell Cache about your child.</h1><p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink/70 sm:text-base">This takes a few minutes. What you share here is what Cache uses so you never have to explain your child twice. You can change or delete it any time from Account.</p></div><div className="px-5 py-6 sm:px-8 sm:py-8"><ProfileForm onSave={completeProfile} /><p className="mt-4 text-xs leading-relaxed text-ink/50">General parenting guidance only. For urgent or health concerns, contact a professional or emergency services.</p></div></section></main>;
  if (appState === 'deleted') return <main className="app-shell"><section className="app-card max-w-lg mx-auto mt-20"><h1 className="font-serif text-3xl">Your account is deleted.</h1><a href="/" className="inline-block mt-6 text-sm underline text-ink/60 hover:text-ink">Back to the home page</a></section></main>;
  if (appState === 'error') return <main className="app-shell"><section className="app-card max-w-lg mx-auto mt-20"><AlertCircle className="size-7 text-terracotta" /><h1 className="font-serif text-3xl mt-4">Something needs another try.</h1><p className="mt-3 text-ink/70">{notice}</p><button className="app-button mt-6" onClick={() => session && void loadAccount(session)}>Reload Cache</button></section></main>;

  const familyPanel = (instance: 'desktop' | 'mobile') => profile && <FamilyPanel instance={instance} nickname={profile.nickname} household={household} loading={householdLoading} error={householdError} onInvite={invitePartner} onCancelInvite={cancelPartnerInvite} onRemove={removePartner} onRetry={() => session && void loadHousehold(session.access_token)} />;
  const guidesPanel = (instance: 'desktop' | 'mobile') => profile && session && <GuidesPanel instance={instance} accessToken={session.access_token} profile={profile} memories={memories} />;
  const memoryManager = (instance: 'desktop' | 'mobile') => <MemoryManager instance={instance} hasPartner={hasPartner} headingRef={instance === 'desktop' ? desktopMemoryHeadingRef : mobileMemoryHeadingRef} memories={memories} limit={memoryLimit} loading={memoriesLoading} error={memoriesError} onUpdate={updateMemory} onDelete={deleteMemory} onRetry={() => session && void loadMemories(session.access_token)} />;
  const nickname = profile?.nickname ?? '';
  const headerButton = 'flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl px-2.5 text-sm font-medium text-ink/70 transition hover:bg-linen hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay sm:px-3';
  const moveDrawerTab = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = DRAWER_TABS.findIndex((tab) => tab.id === drawerTab);
    const offsets: Record<string, number> = { ArrowRight: index + 1, ArrowLeft: index - 1 + DRAWER_TABS.length, Home: 0, End: DRAWER_TABS.length - 1 };
    if (!(event.key in offsets)) return;
    event.preventDefault();
    const next = DRAWER_TABS[offsets[event.key] % DRAWER_TABS.length];
    setDrawerTab(next.id);
    document.getElementById(`drawer-tab-${next.id}`)?.focus();
  };

  return (
    <main className="app-shell flex h-dvh min-h-dvh overflow-hidden bg-paper">
      {profile && <aside className="hidden w-[288px] shrink-0 flex-col overflow-y-auto border-r border-ink/10 bg-linen px-5 pb-8 pt-5 lg:flex" aria-label={`${nickname}’s saved context`}>
        <a href="/" className="mb-6 w-fit font-serif text-[26px] font-semibold">Cache<span className="text-clay">.</span></a>
        <ContextPanel profile={profile} onEdit={() => setEditing(true)} editButtonRef={editButtonRef}>{familyPanel('desktop')}{guidesPanel('desktop')}{memoryManager('desktop')}</ContextPanel>
      </aside>}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-ink/10 bg-paper py-2 pl-2 pr-2 sm:pr-4 lg:px-8 lg:py-3">
          {profile && <button type="button" onClick={() => openContextDrawer(false)} className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-2xl px-2 py-1 text-left transition hover:bg-linen focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay lg:hidden" aria-label={`Open ${nickname}’s saved context`}>
            <ChildAvatar nickname={nickname} size="sm" />
            <span className="flex min-w-0 flex-col"><span className="truncate font-serif text-lg leading-tight">{nickname}</span><span className="text-xs text-ink/65">{memories.length} saved note{memories.length === 1 ? '' : 's'}</span></span>
            <ChevronDown className="size-4 shrink-0 text-ink/60" aria-hidden="true" />
          </button>}
          <h1 className="sr-only lg:not-sr-only lg:text-sm lg:font-medium lg:text-ink/70">Talking about {nickname}</h1>
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <button type="button" onClick={() => setAboutOpen((open) => !open)} aria-expanded={aboutOpen} aria-controls="about-guidance" className={headerButton}><Info className="size-[18px]" aria-hidden="true" /><span className="sr-only sm:not-sr-only">About this guidance</span></button>
            <button ref={accountButtonRef} type="button" onClick={() => setAccountOpen(true)} className={headerButton}><UserRound className="size-[18px] sm:hidden" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Account</span></button>
            <button type="button" onClick={() => void supabase.auth.signOut({ scope: 'local' })} className={headerButton}><LogOut className="size-[18px]" aria-hidden="true" /><span className="sr-only sm:not-sr-only">Sign out</span></button>
          </div>
        </header>
        {(aboutOpen || familyNotice) && <div className="shrink-0 border-b border-ink/10 bg-paper px-[18px] py-3 sm:px-6">
          <div className="mx-auto flex max-w-[680px] flex-col gap-3 xl:max-w-[924px]">
            {aboutOpen && <div id="about-guidance" className="flex max-w-[680px] items-start justify-between gap-3 rounded-2xl bg-linen px-4 py-3 text-sm leading-relaxed text-ink/80"><p>Cache is an AI that offers general parenting guidance. It isn’t medical, mental health, or emergency care. If someone may be in danger right now, Cache will pause the chat and point you to urgent help.</p><button type="button" onClick={() => setAboutOpen(false)} className="-m-1 shrink-0 rounded-lg p-1.5 text-ink/60 hover:text-ink" aria-label="Close about this guidance"><X className="size-4" /></button></div>}
            {familyNotice && <div role={familyNotice.tone === 'error' ? 'alert' : 'status'} className={`flex max-w-[680px] items-start justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm ${familyNotice.tone === 'error' ? 'border-red-700/15 bg-red-50 text-red-800' : 'border-sage/25 bg-mist text-ink'}`}><span>{familyNotice.message}</span><button type="button" onClick={() => setFamilyNotice(null)} className="shrink-0 rounded p-0.5 opacity-60 hover:opacity-100" aria-label="Dismiss"><X className="size-4" /></button></div>}
          </div>
        </div>}
        <div ref={messagesListRef} onScroll={updateMessageScrollPosition} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-live="polite">
          <div ref={messagesContentRef} className="mx-auto flex w-full max-w-[728px] flex-col gap-7 px-[18px] py-6 sm:px-6 sm:py-9 xl:max-w-[972px]">
            {hasEarlierMessages && <div className="flex flex-col items-center gap-1.5">
              <button type="button" onClick={() => void loadEarlierMessages()} disabled={loadingEarlierMessages} className="flex min-h-9 items-center gap-1.5 rounded-full border border-ink/10 bg-white px-3 py-1.5 text-xs font-semibold text-ink/70 transition hover:text-ink disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay">
                {loadingEarlierMessages ? <><Loader2 className="size-3 animate-spin" /> Loading…</> : <><ChevronUp className="size-3" /> Show earlier messages</>}
              </button>
              {earlierMessagesError && <p className="text-xs text-red-800" role="alert">Cache could not load earlier messages. Try again.</p>}
            </div>}
            {!hasMessages && <ChatEmptyState nickname={nickname} prompts={starterPromptsFor(nickname)} onPick={useStarterPrompt} />}
            {messages.map((message) => <Fragment key={message.id}>{message.role === 'parent'
              ? <ChatMessage message={message} />
              : <ChatMessage message={message} aside={wideConversation ? <UsedNotesMargin memories={message.used_memories ?? []} /> : undefined}>
                {!wideConversation && <UsedNotesDisclosure memories={message.used_memories ?? []} onOpen={() => recordProductEvent('memory_use_disclosure_opened', message.id)} />}
                <MemorySuggestionCard suggestions={memorySuggestions[message.id] ?? []} onResolve={resolveMemorySuggestion} onManage={openMemoryManager} />
              </ChatMessage>}</Fragment>)}
            {sending && streamingReply && <div data-testid="streaming-reply"><div aria-hidden="true"><ChatMessage message={{ id: 'streaming-reply', conversation_id: conversation?.id ?? '', user_id: '', role: 'assistant', content: streamingReply, created_at: '' }} /></div><span className="sr-only" role="status">Cache is replying</span></div>}
            {sending && !streamingReply && <div className="flex w-fit items-center gap-2 text-sm text-ink/70" role="status"><Sparkles className="size-4 text-moss" aria-hidden="true" /><span>Cache is thinking<span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span></span><span className="sr-only">Cache is preparing a response</span></div>}
            <div ref={messagesEndRef} />
          </div>
        </div>
        <div className="shrink-0 bg-paper px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-6 sm:pb-5">
          <div className="mx-auto w-full max-w-[680px] xl:max-w-[924px]">
            <div className="max-w-[680px]">
              {hasUnreadMessages && <button type="button" onClick={scrollToLatestMessage} className="mx-auto mb-3 flex min-h-9 w-fit items-center gap-1.5 rounded-full bg-moss px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay">Jump to latest <ChevronUp className="size-3 rotate-180" /></button>}
              {notice && <div className="mb-3 flex items-start justify-between gap-3 rounded-xl border border-red-700/15 bg-red-50 px-3 py-2.5 text-sm text-red-800" role="alert"><span className="whitespace-pre-line">{notice}</span>{failedChatRequest && <button type="button" onClick={() => void sendChatMessage(failedChatRequest.content, failedChatRequest.clientRequestId, false)} className="shrink-0 font-semibold underline underline-offset-2">Try again</button>}{upgradeOffered && <button type="button" onClick={() => setAccountOpen(true)} className="shrink-0 font-semibold underline underline-offset-2">See the Family plan</button>}</div>}
              <ChatComposer value={draft} placeholder={hasMessages ? 'Reply to Cache' : 'What happened?'} sending={sending} stopping={stopping} coarsePointer={coarsePointer} inputRef={messageInputRef} onChange={setDraft} onSubmit={submitDraft} onStop={stopReply} />
            </div>
          </div>
        </div>
      </section>
      {contextOpen && profile && <div className="fixed inset-0 z-30 lg:hidden">
        <button type="button" onClick={closeContext} className="absolute inset-0 bg-ink/40" aria-label="Close saved context" />
        <section ref={contextDrawerRef} className="absolute inset-x-0 bottom-0 flex max-h-[90dvh] flex-col rounded-t-[28px] bg-cream shadow-[0_-12px_32px_-12px_rgba(43,38,34,0.3)]" role="dialog" aria-modal="true" aria-label={`${profile.nickname}'s saved context`}>
          <div className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-ink/20" aria-hidden="true" />
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-3">
            <div className="flex min-w-0 items-center gap-3"><ChildAvatar nickname={nickname} /><div className="min-w-0"><p className="truncate font-serif text-2xl leading-tight">{nickname}</p><p className="mt-0.5 text-[13px] text-ink/65">{ageLabel(profile)}</p></div></div>
            <button type="button" onClick={closeContext} className="grid size-11 shrink-0 place-items-center rounded-xl text-ink/70 hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay" aria-label="Close saved context"><X className="size-5" /></button>
          </div>
          <div role="tablist" aria-label={`${nickname}’s details`} onKeyDown={moveDrawerTab} className="mx-4 mt-4 grid shrink-0 grid-cols-4 gap-1 rounded-2xl bg-linen p-1">
            {DRAWER_TABS.map((tab) => <button key={tab.id} id={`drawer-tab-${tab.id}`} type="button" role="tab" aria-selected={drawerTab === tab.id} aria-controls="drawer-tab-panel" tabIndex={drawerTab === tab.id ? 0 : -1} onClick={() => setDrawerTab(tab.id)} className={`min-h-10 rounded-xl text-[13px] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-clay ${drawerTab === tab.id ? 'bg-paper font-semibold text-ink shadow-sm' : 'text-ink/70 hover:text-ink'}`}>{tab.label}</button>)}
          </div>
          <div id="drawer-tab-panel" role="tabpanel" aria-labelledby={`drawer-tab-${drawerTab}`} className="min-h-0 flex-1 overflow-y-auto px-5 pb-8 pt-4 [&>section:first-child]:mt-0 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0">
            {drawerTab === 'about' && <ContextPanel profile={profile} showHeader={false} onEdit={() => { closeContext(); setEditing(true); }} editButtonRef={editButtonRef} />}
            {drawerTab === 'notes' && memoryManager('mobile')}
            {drawerTab === 'guides' && guidesPanel('mobile')}
            {drawerTab === 'family' && familyPanel('mobile')}
          </div>
        </section>
      </div>}
      {editing && profile && <div className="fixed inset-0 z-40 grid place-items-center bg-ink/35 p-4" role="presentation"><section ref={editDialogRef} className="context-form-workspace flex max-h-[calc(100dvh-2rem)] w-full max-w-3xl flex-col" role="dialog" aria-modal="true" aria-labelledby="edit-context-title"><div className="flex shrink-0 items-start justify-between gap-5 border-b border-ink/10 px-5 py-5 sm:px-8 sm:py-6"><div><p className="app-eyebrow">Saved context</p><h2 id="edit-context-title" className="mt-2 font-serif text-3xl">Update {profile.nickname}’s context</h2><p className="mt-2 text-sm leading-relaxed text-ink/65">Keep the details that help Cache support your family up to date.</p></div><button ref={editCloseButtonRef} type="button" onClick={closeEditing} className="rounded-lg p-2 text-ink/60 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta" aria-label="Close context editor"><X className="size-5" /></button></div><div className="min-h-0 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8"><ProfileForm initialProfile={profile} onSave={(saved) => { setProfile(saved); closeEditing(); }} onCancel={closeEditing} /></div></section></div>}
      {inviteChoice && <div className="fixed inset-0 z-50 grid place-items-center bg-ink/35 p-4" role="presentation"><section className="app-card w-full max-w-md" role="dialog" aria-modal="true" aria-labelledby="join-family-title">
        <p className="app-eyebrow">Partner invite</p>
        <h2 id="join-family-title" className="mt-2 font-serif text-2xl">Join your partner’s family?</h2>
        <p className="mt-3 text-sm leading-relaxed text-ink/70">You already set up {profile?.nickname ?? 'a child profile'} on your own. Joining replaces that profile, its saved memories, and your chat with your partner’s. You can download your data from Account first.</p>
        <div className="mt-6 flex flex-wrap gap-3"><button type="button" autoFocus onClick={() => void joinPartnerFamily()} className="app-button">Join and replace mine</button><button type="button" onClick={keepOwnFamily} className="rounded-xl px-4 py-3 text-sm font-semibold text-ink/70 hover:bg-ink/5 hover:text-ink">Keep mine</button></div>
      </section></div>}
      {accountOpen && <div className="fixed inset-0 z-40 overflow-y-auto bg-ink/35 p-4" role="presentation"><section ref={accountDialogRef} className="app-card mx-auto my-8 max-w-xl" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title"><div className="flex items-start justify-between gap-4"><div><p className="app-eyebrow">Account settings</p><h2 id="account-dialog-title" className="mt-2 font-serif text-3xl">Your Cache data</h2></div><button ref={accountCloseButtonRef} type="button" onClick={closeAccount} className="rounded-lg p-2 text-ink/60 hover:bg-ink/5 hover:text-ink" aria-label="Close account settings"><X className="size-5" /></button></div><div className="mt-6">{accountNotice && <div role={accountNotice.tone === 'error' ? 'alert' : 'status'} className={accountNotice.tone === 'error' ? 'context-error-summary mb-4' : 'mb-4 flex items-start gap-3 rounded-2xl border border-sage/25 bg-sage/10 p-4 text-sm text-ink'}>{accountNotice.tone === 'error' && <AlertCircle className="mt-0.5 size-4 shrink-0" />}<span>{accountNotice.message}</span></div>}{session && <PlanPanel accessToken={session.access_token} returnedFromCheckout={billingReturn === 'success' || billingReturn === 'portal'} />}<AccountPanel exporting={exporting} deleting={deleting} deleteConfirmation={deleteConfirmation} onExport={() => void downloadData()} onDeleteConfirmationChange={setDeleteConfirmation} onDelete={() => void deleteAccount()} /></div></section></div>}
    </main>
  );
}
