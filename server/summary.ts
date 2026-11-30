import { ThinkingLevel } from '@google/genai';
import * as Sentry from '@sentry/node';
import { asRecord } from './errors.js';
import { logEvent } from './http.js';
import type { AppContext, ConversationSummary } from './types.js';

type SummaryContext = Pick<AppContext, 'supabase' | 'gemini' | 'geminiModel'>;

// Gemini sees this many recent messages verbatim; older ones reach it through the
// rolling conversation summary.
export const historyWindowSize = 20;
// Fold older messages into the summary in batches, so it is refreshed about every
// five exchanges rather than on every reply.
export const summaryBatchMin = 10;
export const summaryBatchMax = 40;
export const summaryMaxLength = 1500;

export function readConversationSummary(conversation: { conversation_summaries?: unknown } | null | undefined): ConversationSummary | null {
  const embedded = conversation?.conversation_summaries;
  const row = Array.isArray(embedded) ? embedded[0] : embedded;
  const record = asRecord(row);
  if (!record || typeof record.summary !== 'string' || typeof record.summarized_through !== 'string' || !record.summary.trim()) return null;
  return { summary: record.summary, summarized_through: record.summarized_through };
}

export function summaryPrompt(nickname: string, previousSummary: string | null, messages: Array<{ role: string; content: string }>) {
  const transcript = messages.map((item) => `${item.role === 'parent' ? 'Parent' : 'Cache'}: ${item.content}`).join('\n');
  return `You keep a running summary of a parent's ongoing conversation with Cache, a parenting guide, about their young child ${nickname}. Update the summary so Cache can remember what came before the recent messages it can see.\n\nKeep: recurring situations and how they went, what the parent has already tried and whether it helped or not, the parent's preferences for how to get help, and open questions Cache asked or promised to follow up on. Prefer recent information when it conflicts with older information.\nDo not add diagnoses, medical claims, judgments about the parent or child, or anything that was not said. Leave out greetings, safety handoff messages, and Cache's general advice unless the parent reported back on it.\nWrite plain sentences in the third person, at most ${summaryMaxLength} characters. Return only the summary text.\n\nCurrent summary:\n${previousSummary ?? '(none yet)'}\n\nOlder messages to fold in, oldest first:\n${transcript}`;
}

export async function refreshConversationSummary({ supabase, gemini, geminiModel }: SummaryContext, { conversationId, userId, nickname, previous, windowStartsAt, requestId }: {
  conversationId: string;
  userId: string;
  nickname: string;
  previous: ConversationSummary | null;
  windowStartsAt: string;
  requestId: string;
}) {
  try {
    let olderQuery = supabase.from('messages')
      .select('role, content, created_at')
      .eq('conversation_id', conversationId)
      .lt('created_at', windowStartsAt);
    if (previous) olderQuery = olderQuery.gt('created_at', previous.summarized_through);
    const { data: older, error: olderError } = await olderQuery.order('created_at', { ascending: true }).limit(summaryBatchMax);
    if (olderError) throw olderError;
    const batch = (older ?? []) as Array<{ role: string; content: string; created_at: string }>;
    if (batch.length < summaryBatchMin) return;

    const generated = await gemini.models.generateContent({
      model: geminiModel,
      contents: summaryPrompt(nickname, previous?.summary ?? null, batch),
      config: { abortSignal: AbortSignal.timeout(20_000), thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
    });
    const summary = (generated.text ?? '').trim().slice(0, summaryMaxLength);
    if (!summary) return;
    const { error: saveError } = await supabase.from('conversation_summaries').upsert({
      conversation_id: conversationId,
      user_id: userId,
      summary,
      summarized_through: batch[batch.length - 1].created_at,
      updated_at: new Date().toISOString(),
    });
    if (saveError) throw saveError;
    logEvent('conversation_summary_updated', requestId, { messages: batch.length });
  } catch (error) {
    // The reply is already saved; a missed refresh is retried on a later reply.
    Sentry.captureException(error, { tags: { event: 'conversation_summary_failed' } });
    logEvent('conversation_summary_failed', requestId);
  }
}
