// F-04 / C-04: turn free-text menu suggestions into comparable keys so duplicates merge.
const FILLER = new Set(['a', 'an', 'the', 'some', 'please', 'try', 'trying', 'eat', 'eating', 'soo', 'you', 'should', 'must', 'food', 'dish', 'real', 'authentic', 'and', 'of', 'with', 'from', 'pls', 'plz', 'next']);

function stem(w: string): string {
  if (w.length > 4 && w.endsWith('es') && !w.endsWith('ses')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .map(stem)
    .join(' ')
    .trim();
}

function trigrams(s: string): Set<string> {
  const t = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i < t.length - 2; i++) out.add(t.slice(i, i + 3));
  return out;
}

/** 0..1. Mix of word overlap and character trigram overlap, so "birria taco" ~ "birria tacos from la". */
export function similarity(a: string, b: string): number {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const wa = new Set(na.split(' '));
  const wb = new Set(nb.split(' '));
  const inter = [...wa].filter((w) => wb.has(w)).length;
  const jaccard = inter / (wa.size + wb.size - inter);
  const ta = trigrams(na);
  const tb = trigrams(nb);
  const tinter = [...ta].filter((g) => tb.has(g)).length;
  const dice = (2 * tinter) / (ta.size + tb.size);
  return Math.max(jaccard, dice);
}

export const SAME_DISH = 0.62;

export const CATEGORIES = ['Mexican', 'Filipino', 'Korean', 'Indian', 'Japanese', 'Thai', 'Vietnamese', 'Chinese', 'Middle Eastern', 'Southern US', 'Dessert', 'Fast food', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

const KEYWORDS: [Category, RegExp][] = [
  ['Mexican', /\b(taco|birria|burrito|tamale|enchilada|pozole|mole|quesadilla|elote|churro|tostada|carnitas|al pastor)/],
  ['Filipino', /\b(adobo|sinigang|lechon|halo halo|halo-halo|lumpia|sisig|pancit|ube|balut|kare kare|jollibee|filipino)/],
  ['Korean', /\b(kimchi|bulgogi|tteok|bibimbap|jjajang|samgyeop|korean|soju|hotteok|gimbap|kimbap)/],
  ['Indian', /\b(biryani|dosa|samosa|pani puri|curry|masala|paneer|naan|chaat|vada|idli|tikka)/],
  ['Japanese', /\b(sushi|ramen|takoyaki|okonomiyaki|tempura|udon|onigiri|natto|katsu|mochi)/],
  ['Thai', /\b(pad thai|tom yum|som tam|mango sticky|green curry|khao)/],
  ['Vietnamese', /\b(pho|banh mi|bun bo|spring roll|banh xeo)/],
  ['Chinese', /\b(dumpling|xiao long|hot pot|mapo|peking|dim sum|chow mein|bao)/],
  ['Middle Eastern', /\b(shawarma|falafel|kebab|hummus|kunafa|knafeh|baklava|mansaf)/],
  ['Southern US', /\b(gumbo|jambalaya|grits|crawfish|biscuits|bbq|brisket|fried chicken|po boy)/],
  ['Dessert', /\b(cake|pie|donut|doughnut|ice cream|cookie|pastry|croissant|tart|pudding|cheesecake)/],
  ['Fast food', /\b(burger|fries|nugget|pizza|hot dog|drive thru|value meal)/],
];

export function guessCategory(title: string): Category {
  const t = title.toLowerCase();
  for (const [cat, re] of KEYWORDS) if (re.test(t)) return cat;
  return 'Other';
}

export function findSimilar<T extends { title: string }>(title: string, pool: T[], limit = 3): (T & { score: number })[] {
  return pool
    .map((p) => ({ ...p, score: similarity(title, p.title) }))
    .filter((p) => p.score >= 0.45)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
