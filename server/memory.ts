import { memoryTypes, type GeneratedMemorySuggestion, type MemoryType, type StoredMemory, type UsedMemory } from './types.js';

// Matches the per-child limit enforced by resolve_memory_suggestion.
export const memoryLimit = 12;
export const unsafeMemoryPattern = /\b(autism|adhd|anxiety disorder|depression|diagnos(?:e|is)|allerg(?:y|ic)|medication|prescri(?:be|ption)|medical condition|therapy|therapist|abuse|neglect|dangerous|bad child|bad parent)\b/i;

export function normalizeMemoryContent(content: string) {
  return content.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseMemorySuggestions(value: string | undefined): GeneratedMemorySuggestion[] {
  if (!value) return [];
  const match = value.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    const parsed = JSON.parse(match[0]);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.flatMap((item): GeneratedMemorySuggestion[] => {
      const type = typeof item?.type === 'string' ? item.type : '';
      const content = typeof item?.content === 'string' ? item.content.trim().replace(/\s+/g, ' ') : '';
      const normalized = normalizeMemoryContent(content);
      if (!memoryTypes.includes(type as MemoryType) || !content || content.length > 280 || unsafeMemoryPattern.test(content) || seen.has(normalized)) return [];
      seen.add(normalized);
      return [{ type: type as MemoryType, content }];
    }).slice(0, 3);
  } catch {
    return [];
  }
}

export function formatApprovedMemories(memories: StoredMemory[]) {
  if (!memories.length) return '(none)';
  const grouped = new Map<MemoryType, StoredMemory[]>();
  for (const memory of memories) {
    const items = grouped.get(memory.memory_type) ?? [];
    items.push(memory);
    grouped.set(memory.memory_type, items);
  }
  return [...grouped.entries()].map(([type, items]) => [
    `${type}:`,
    ...items.map((memory) => `- [${memory.id}] ${memory.content.replace(/\s+/g, ' ').trim()}`),
  ].join('\n')).join('\n');
}

export function serializeMemoryUses(rows: Array<{ child_memory_id: string | null; memory_type_snapshot: MemoryType; content_snapshot: string }> | null | undefined): UsedMemory[] {
  return (rows ?? []).map((row) => ({
    memory_id: row.child_memory_id,
    memory_type: row.memory_type_snapshot,
    content: row.content_snapshot,
  }));
}
