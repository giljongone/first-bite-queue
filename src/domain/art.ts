// Which painted sticker (public/art/dishes/<id>.png) a dish gets: its own picture if it has one, else its cuisine's.
import { guessCategory } from './text';

const DISH_BY_CATEGORY: Record<string, string> = {
  Mexican: 'mexican', Filipino: 'filipino', Korean: 'korean', Indian: 'indian', Japanese: 'japanese', Thai: 'thai',
  Vietnamese: 'vietnamese', Chinese: 'chinese', 'Middle Eastern': 'other', 'Southern US': 'southern-us',
  Dessert: 'dessert', 'Fast food': 'fast-food', Other: 'other',
};
/** A few dishes in the demo list have their own picture. */
const DISH_BY_WORD: [RegExp, string][] = [[/durian/i, 'durian'], [/\bube\b/i, 'ube-cake'], [/sushi/i, 'sushi'], [/samosa/i, 'samosa'], [/churro/i, 'churros']];

export function dishArtId(title = '', category?: string): string {
  const own = DISH_BY_WORD.find(([re]) => re.test(title))?.[1];
  if (own) return own;
  return DISH_BY_CATEGORY[category && category !== 'Other' ? category : guessCategory(title)] ?? 'other';
}
