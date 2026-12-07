import { createHash, randomBytes } from 'node:crypto';

// Each user belongs to at most one household; the child profile belongs to the household.
export async function findHouseholdId(supabase: any, userId: string): Promise<string | null> {
  const { data, error } = await supabase.from('household_members').select('household_id').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.household_id ?? null;
}

export function createInviteToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, tokenHash: hashInviteToken(token) };
}

export function hashInviteToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export const inviteTokenPattern = /^[A-Za-z0-9_-]{43}$/;
export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type MemoryRow = {
  id: string;
  child_profile_id: string;
  user_id: string | null;
  memory_type: string;
  content: string;
  parent_action: string;
  created_at: string;
  updated_at: string;
};

// Memories are shared, so each one says whether the signed-in parent added it
// instead of exposing the partner's account ID.
export function serializeSharedMemory(memory: MemoryRow, userId: string) {
  return {
    id: memory.id,
    child_profile_id: memory.child_profile_id,
    memory_type: memory.memory_type,
    content: memory.content,
    parent_action: memory.parent_action,
    added_by_me: memory.user_id === userId,
    created_at: memory.created_at,
    updated_at: memory.updated_at,
  };
}
