import type { ChildMemory, ChildProfile, MemoryType } from './types';

export type GuideSection = MemoryType | 'challenges' | 'notes';
export type GuideProfileField = 'routines' | 'challenges' | 'parent_notes';
export type GuideDuration = 'day' | 'week' | 'never';

export const guideBasicsFields = [
  { key: 'emergency_contacts', label: 'Emergency contacts', placeholder: 'Mom (Sam): 555-0100\nDad (Joe): 555-0101' },
  { key: 'allergies', label: 'Allergies', placeholder: 'Peanuts. Epi-pen is in the blue bag.' },
  { key: 'medications', label: 'Medications', placeholder: 'None, or what, when and how much.' },
  { key: 'doctor', label: 'Doctor', placeholder: 'Dr. Lee, Main St Pediatrics: 555-0199' },
  { key: 'house_rules', label: 'House rules', placeholder: 'No screens after dinner. Snacks from the low shelf.' },
] as const;

export type GuideBasicsKey = typeof guideBasicsFields[number]['key'];
export type GuideBasics = Partial<Record<GuideBasicsKey, string>>;

// Headings as the recipient reads them, in the order a new guide starts with.
export const guideSectionLabels: Record<GuideSection, string> = {
  routine: 'Routines',
  helps: 'What usually works',
  challenges: 'What’s hard right now',
  trigger: 'What can set things off',
  worsens: 'What makes it harder',
  sensory_context: 'Sensory needs',
  school_context: 'School and daycare',
  parent_preference: 'How we do things',
  recurring_situation: 'Things that come up',
  notes: 'Notes from home',
};

export const defaultSectionOrder = Object.keys(guideSectionLabels) as GuideSection[];

export interface GuideItem {
  memory_id: string | null;
  profile_field: GuideProfileField | null;
  section: GuideSection;
  display_text: string;
}

export interface CareGuide {
  id: string;
  recipient_label: string;
  sender_name: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  basics: GuideBasics;
  open_count: number;
  last_opened_at: string | null;
  created_at: string;
  updated_at: string;
  created_by_me: boolean;
  items: GuideItem[];
}

export interface SharedGuideData {
  recipient_label: string;
  sender_name: string | null;
  nickname: string;
  birth_month: number;
  birth_year: number;
  pronouns: string | null;
  basics: GuideBasics;
  items: { section: GuideSection; text: string }[];
}

// One thing the parent can tick: a profile field or a saved memory.
export interface GuideCandidate {
  key: string;
  memoryId: string | null;
  profileField: GuideProfileField | null;
  section: GuideSection;
  original: string;
  text: string;
  checked: boolean;
}

const ALREADY_TRIED_HEADER = 'Already tried:\n';

// parent_notes may start with the "Already tried" list from onboarding, which
// is for Cache, not a sitter; only the free notes are offered.
function freeParentNotes(stored: string | null) {
  if (!stored) return '';
  if (!stored.startsWith(ALREADY_TRIED_HEADER)) return stored;
  const dividerAt = stored.indexOf('\n\n');
  return dividerAt === -1 ? '' : stored.slice(dividerAt + 2);
}

export function candidateKey(item: { memory_id?: string | null; profile_field?: string | null }) {
  return item.memory_id ? `m:${item.memory_id}` : `p:${item.profile_field}`;
}

// Drafts a guide from the profile and saved memories. Nothing starts checked.
// When editing, the guide's own items come first, checked, with their wording.
export function draftGuide(profile: ChildProfile, memories: ChildMemory[], guide?: CareGuide | null) {
  const candidates: GuideCandidate[] = [];
  const profileDrafts: [GuideProfileField, GuideSection, string][] = [
    ['routines', 'routine', profile.routines],
    ['challenges', 'challenges', profile.challenges],
    ['parent_notes', 'notes', freeParentNotes(profile.parent_notes)],
  ];
  for (const [field, section, text] of profileDrafts) {
    if (text.trim()) candidates.push({ key: `p:${field}`, memoryId: null, profileField: field, section, original: text.trim(), text: text.trim(), checked: false });
  }
  for (const memory of memories) {
    candidates.push({ key: `m:${memory.id}`, memoryId: memory.id, profileField: null, section: memory.memory_type, original: memory.content, text: memory.content, checked: false });
  }

  if (!guide) return { candidates, sectionOrder: [...defaultSectionOrder] };

  const byKey = new Map(candidates.map((candidate) => [candidate.key, candidate]));
  const shared: GuideCandidate[] = guide.items.map((item) => {
    const key = candidateKey(item);
    const existing = byKey.get(key);
    byKey.delete(key);
    return {
      key,
      memoryId: item.memory_id,
      profileField: item.profile_field,
      section: item.section,
      original: existing?.original ?? item.display_text,
      text: item.display_text,
      checked: true,
    };
  });
  const sectionOrder = [...new Set([...guide.items.map((item) => item.section), ...defaultSectionOrder])];
  return { candidates: [...shared, ...byKey.values()], sectionOrder };
}

// Checked items in reading order: sections as ordered, items in list order.
export function guideItemsFor(candidates: GuideCandidate[], sectionOrder: GuideSection[]) {
  return sectionOrder.flatMap((section) => candidates
    .filter((candidate) => candidate.checked && candidate.section === section && candidate.text.trim())
    .map((candidate) => ({
      ...(candidate.memoryId ? { memoryId: candidate.memoryId } : { profileField: candidate.profileField }),
      text: candidate.text.trim(),
    })));
}

// Groups a guide's items under their headings, sections in the order the parent chose.
export function groupGuideItems(items: { section: GuideSection; text: string }[]) {
  const groups: { section: GuideSection; label: string; texts: string[] }[] = [];
  for (const item of items) {
    let group = groups.find((existing) => existing.section === item.section);
    if (!group) {
      group = { section: item.section, label: guideSectionLabels[item.section] ?? 'More', texts: [] };
      groups.push(group);
    }
    group.texts.push(item.text);
  }
  return groups;
}

export function guideStatus(guide: Pick<CareGuide, 'revoked_at' | 'expires_at'>, now = Date.now()) {
  if (guide.revoked_at) return 'off' as const;
  if (guide.expires_at && new Date(guide.expires_at).getTime() <= now) return 'expired' as const;
  return 'active' as const;
}

export function guideTokenFromPath(pathname: string) {
  const match = /^\/g\/([A-Za-z0-9_-]{43})\/?$/.exec(pathname);
  return match ? match[1] : null;
}
