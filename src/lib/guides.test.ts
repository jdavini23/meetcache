import { describe, expect, it } from 'vitest';
import { draftGuide, groupGuideItems, guideItemsFor, guideStatus, guideTokenFromPath, type CareGuide } from './guides';
import type { ChildMemory, ChildProfile } from './types';

const profile: ChildProfile = {
  id: 'profile-1',
  user_id: 'user-1',
  nickname: 'Leo',
  birth_month: 3,
  birth_year: 2022,
  pronouns: null,
  routines: 'Bath at 7, two books.',
  challenges: 'Bedtime stalling.',
  parent_notes: 'Already tried:\nSticker chart\n\nLoves trucks.',
  created_at: '2026-12-01T00:00:00.000Z',
  updated_at: '2026-12-01T00:00:00.000Z',
};

const memory = (id: string, memory_type: ChildMemory['memory_type'], content: string): ChildMemory => ({
  id, child_profile_id: 'profile-1', memory_type, content, parent_action: 'accepted', created_at: '', updated_at: '',
});

const memories = [memory('m-1', 'helps', 'Two pajama choices.'), memory('m-2', 'trigger', 'Being rushed.')];

describe('draftGuide', () => {
  it('offers the profile and every memory, all unchecked', () => {
    const { candidates } = draftGuide(profile, memories);

    expect(candidates.map((candidate) => candidate.key)).toEqual(['p:routines', 'p:challenges', 'p:parent_notes', 'm:m-1', 'm:m-2']);
    expect(candidates.every((candidate) => !candidate.checked)).toBe(true);
  });

  it('leaves the "already tried" list out of the notes', () => {
    const notes = draftGuide(profile, []).candidates.find((candidate) => candidate.key === 'p:parent_notes');
    expect(notes?.text).toBe('Loves trucks.');
    expect(draftGuide({ ...profile, parent_notes: 'Already tried:\nTimers' }, []).candidates.some((candidate) => candidate.key === 'p:parent_notes')).toBe(false);
  });

  it('restores an existing guide’s choices, wording and section order', () => {
    const guide = {
      items: [
        { memory_id: 'm-2', profile_field: null, section: 'trigger', display_text: 'Don’t rush him.' },
        { memory_id: null, profile_field: 'routines', section: 'routine', display_text: 'Bath at 7.' },
      ],
    } as CareGuide;

    const { candidates, sectionOrder } = draftGuide(profile, memories, guide);

    expect(candidates.filter((candidate) => candidate.checked).map((candidate) => [candidate.key, candidate.text, candidate.original]))
      .toEqual([['m:m-2', 'Don’t rush him.', 'Being rushed.'], ['p:routines', 'Bath at 7.', 'Bath at 7, two books.']]);
    expect(sectionOrder.slice(0, 2)).toEqual(['trigger', 'routine']);
    expect(new Set(sectionOrder).size).toBe(sectionOrder.length);
  });
});

describe('guideItemsFor', () => {
  it('sends checked items in section order', () => {
    const { candidates, sectionOrder } = draftGuide(profile, memories);
    const chosen = candidates.map((candidate) => ({ ...candidate, checked: candidate.key !== 'p:challenges' }));

    expect(guideItemsFor(chosen, ['trigger', ...sectionOrder.filter((section) => section !== 'trigger')])).toEqual([
      { memoryId: 'm-2', text: 'Being rushed.' },
      { profileField: 'routines', text: 'Bath at 7, two books.' },
      { memoryId: 'm-1', text: 'Two pajama choices.' },
      { profileField: 'parent_notes', text: 'Loves trucks.' },
    ]);
  });
});

describe('groupGuideItems', () => {
  it('keeps the order the parent chose', () => {
    expect(groupGuideItems([
      { section: 'helps', text: 'a' },
      { section: 'routine', text: 'b' },
      { section: 'helps', text: 'c' },
    ])).toEqual([
      { section: 'helps', label: 'What usually works', texts: ['a', 'c'] },
      { section: 'routine', label: 'Routines', texts: ['b'] },
    ]);
  });
});

describe('guide helpers', () => {
  it('reads the token from a guide path', () => {
    expect(guideTokenFromPath(`/g/${'a'.repeat(43)}`)).toBe('a'.repeat(43));
    expect(guideTokenFromPath('/g/short')).toBeNull();
  });

  it('reports whether a guide still works', () => {
    const now = Date.parse('2026-12-07T12:00:00Z');
    expect(guideStatus({ revoked_at: null, expires_at: null }, now)).toBe('active');
    expect(guideStatus({ revoked_at: null, expires_at: '2026-12-07T11:00:00Z' }, now)).toBe('expired');
    expect(guideStatus({ revoked_at: '2026-12-07T10:00:00Z', expires_at: null }, now)).toBe('off');
  });
});
