import { describe, expect, it } from 'vitest';
import { findSimilar, guessCategory, normalizeTitle, SAME_DISH, similarity } from './text';
import { LIMITS, rank, summarizeBites, tongueBadge } from './rules';

describe('duplicate detection (F-04)', () => {
  it('normalizes filler words and plurals', () => {
    expect(normalizeTitle('Please try the Birria Tacos!!')).toBe('birria taco');
  });
  it('treats near-identical requests as the same dish', () => {
    expect(similarity('Birria tacos', 'birria taco from LA')).toBeGreaterThanOrEqual(SAME_DISH);
    expect(similarity('Jollibee chicken joy', 'jollibee chickenjoy')).toBeGreaterThanOrEqual(0.5);
  });
  it('keeps different dishes apart', () => {
    expect(similarity('Birria tacos', 'Chicken adobo')).toBeLessThan(SAME_DISH);
  });
  it('shows up to 3 similar suggestions, best first', () => {
    const pool = [{ title: 'Birria Tacos' }, { title: 'Birria ramen' }, { title: 'Pho' }, { title: 'birria quesatacos' }, { title: 'Tacos al pastor' }];
    const out = findSimilar('birria taco', pool);
    expect(out.length).toBeLessThanOrEqual(3);
    expect(out[0].title).toBe('Birria Tacos');
  });
  it('guesses categories', () => {
    expect(guessCategory('Chicken Adobo')).toBe('Filipino');
    expect(guessCategory('Pani Puri')).toBe('Indian');
    expect(guessCategory('Mystery stew')).toBe('Other');
  });
});

describe('ranking', () => {
  it('orders by votes, then suggestions, then age', () => {
    const r = rank([
      { cluster_id: 1, title: 'A', category: 'Other', votes: 5, suggestions: 1, pinned: false, first_at: '2026-11-02' },
      { cluster_id: 2, title: 'B', category: 'Other', votes: 9, suggestions: 1, pinned: false, first_at: '2026-11-03' },
      { cluster_id: 3, title: 'C', category: 'Other', votes: 5, suggestions: 3, pinned: false, first_at: '2026-11-04' },
    ]);
    expect(r.map((x) => x.title)).toEqual(['B', 'C', 'A']);
  });
});

describe('Bite Along (F-13, F-14)', () => {
  const bite = (stars: number, cry = 3, phase: 'blind' | 'after_video' = 'blind', line = 'pretty good honestly') => ({ stars, cry_level: cry, one_liner: line, phase, cant_get: false });
  it('hides the average below the minimum number of bites', () => {
    const s = summarizeBites(Array.from({ length: LIMITS.minBitesForAverage - 1 }, () => bite(4)));
    expect(s.average).toBeNull();
    expect(s.bites).toBe(LIMITS.minBitesForAverage - 1);
  });
  it("averages, counts cry levels and ignores can't-get-it-here", () => {
    const rows = [...Array.from({ length: 10 }, (_, i) => bite(i % 2 ? 4 : 3, 5)), { stars: null, cry_level: null, one_liner: null, phase: 'blind' as const, cant_get: true }];
    const s = summarizeBites(rows);
    expect(s.average).toBe(3.5);
    expect(s.cryDistribution[4]).toBe(10);
    expect(s.cantGet).toBe(1);
  });
  it('awards Same Tongue and Hot Take', () => {
    expect(tongueBadge(4.5, 4.0)).toBe('same_tongue');
    expect(tongueBadge(2, 4.5)).toBe('hot_take');
    expect(tongueBadge(3, 4.5)).toBeNull();
  });
});
