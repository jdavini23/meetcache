import type { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { SafetyCategory } from '../src/lib/safety.js';
import type { BillingConfig } from './billing.js';

export type WaitlistAlertConfig = {
  secret?: string;
  resendApiKey?: string;
  to?: string;
  from?: string;
  inviteFrom?: string;
  inviteReplyTo?: string;
  appUrl?: string;
  fetchImpl?: typeof fetch;
};

export type AppDependencies = {
  // The application uses the service-role client dynamically across several tables.
  // Keep this boundary structural so tests can inject a lightweight fake client.
  supabase: any;
  gemini: GoogleGenAI;
  geminiModel: string;
  // Tried once after the primary model keeps failing with an overload error.
  geminiFallbackModel?: string;
  // How much Gemini thinks before a chat reply. More thinking delays the first
  // streamed word; see geminiThinkingLevelFromEnv.
  geminiThinkingLevel?: ThinkingLevel;
  // Waits before each retry of the primary model after an overload error.
  generationRetryDelaysMs?: number[];
  rateLimitMax?: number;
  rateLimitWindowSeconds?: number;
  dailyLimitMax?: number;
  staleRequestSeconds?: number;
  generationTimeoutSeconds?: number;
  // How long one streaming attempt may wait for Gemini's first chunk before it
  // is abandoned for the next attempt.
  firstResponseTimeoutSeconds?: number;
  waitlistAlert?: WaitlistAlertConfig;
  // Stripe billing for the Family plan. Absent means billing is off: no free cap, no paywall.
  billing?: BillingConfig;
  // Lowercased emails allowed to use /admin (ADMIN_EMAILS). Empty means the admin API answers 404.
  adminEmails?: string[];
};

export type StoredMessage = {
  id: string;
  conversation_id: string;
  user_id: string;
  role: 'parent' | 'assistant';
  content: string;
  created_at: string;
  response_status: 'pending' | 'failed' | 'completed' | null;
  processing_started_at: string | null;
  in_reply_to?: string | null;
  memory_suggestion_eligible?: boolean;
  used_memories?: UsedMemory[];
};

export const memoryTypes = ['trigger', 'helps', 'worsens', 'parent_preference', 'recurring_situation', 'routine', 'school_context', 'sensory_context'] as const;
export type MemoryType = typeof memoryTypes[number];

export type GeneratedMemorySuggestion = {
  type: MemoryType;
  content: string;
};

export type StoredMemory = {
  id: string;
  memory_type: MemoryType;
  content: string;
};

export type UsedMemory = {
  memory_id: string | null;
  memory_type: MemoryType;
  content: string;
};

export type ParsedCoachingResponse = {
  content: string;
  usedMemories: UsedMemory[];
  safetyCategory: SafetyCategory;
};

export type ConversationSummary = { summary: string; summarized_through: string };

// The dependencies every route module receives, with createApp's defaults applied.
export type AppContext = Required<Omit<AppDependencies, 'geminiFallbackModel' | 'billing'>> & Pick<AppDependencies, 'geminiFallbackModel' | 'billing'>;
