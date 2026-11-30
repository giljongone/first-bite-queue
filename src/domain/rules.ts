// Product rules from the PRD (F-03, F-05, F-08, F-13, F-14, R-01..R-03).
export const LIMITS = {
  suggestionsPerWeek: { free: 3, member: 10 },
  votesPerWeek: 10,
  titleMax: 60,
  reasonMax: 140,
  biteLineMax: 80,
  minBitesForAverage: 10,
};

export const PRICES = { clubMonthlyCents: 499, pinCents: 299, brandFeeCents: 4900 };

export type BiteInput = {
  stars: number | string | null;
  cry_level: number | null;
  one_liner: string | null;
  phase: 'blind' | 'after_video';
  cant_get: boolean;
};

export type FanSummary = {
  bites: number;
  blindBites: number;
  cantGet: number;
  average: number | null; // null when fewer than minBitesForAverage
  cryDistribution: number[]; // index 0..4 -> cry level 1..5
  topLines: string[];
};

export function summarizeBites(rows: BiteInput[]): FanSummary {
  const rated = rows.filter((r) => !r.cant_get && r.stars != null);
  const cryDistribution = [0, 0, 0, 0, 0];
  for (const r of rated) if (r.cry_level && r.cry_level >= 1 && r.cry_level <= 5) cryDistribution[r.cry_level - 1]++;
  const avg = rated.length ? rated.reduce((s, r) => s + Number(r.stars), 0) / rated.length : 0;
  const topLines = rated
    .filter((r) => r.one_liner && r.phase === 'blind')
    .map((r) => (r.one_liner as string).trim())
    .filter((l, i, a) => l.length >= 8 && a.indexOf(l) === i)
    .slice(0, 3);
  return {
    bites: rated.length,
    blindBites: rated.filter((r) => r.phase === 'blind').length,
    cantGet: rows.filter((r) => r.cant_get).length,
    average: rated.length >= LIMITS.minBitesForAverage ? Math.round(avg * 10) / 10 : null,
    cryDistribution,
    topLines,
  };
}

/** F-08 / section 6.5: fun badges only, no money attached. */
export function tongueBadge(fanStars: number, sooStars: number): 'same_tongue' | 'hot_take' | null {
  const d = Math.abs(fanStars - sooStars);
  if (d <= 0.5) return 'same_tongue';
  if (d >= 2) return 'hot_take';
  return null;
}

export type RankedItem = { cluster_id: number; title: string; category: string; votes: number; suggestions: number; pinned: boolean; first_at: string };

/** Weekly ranking: merged duplicates add up; ties break by who asked first. */
export function rank(items: RankedItem[]): RankedItem[] {
  return [...items].sort((a, b) => b.votes - a.votes || b.suggestions - a.suggestions || a.first_at.localeCompare(b.first_at));
}

export function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}
