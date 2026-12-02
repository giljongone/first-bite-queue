// Cuts the Gemini sheets into app art.
// Run: node tools/art/process.mjs <gemini folder>   (expects *-fb_mascot.png, *-fb_dishes_a.png, *-fb_dishes_b.png, *-fb_hero.png)
// Also: *-fb_badges.png -> public/art/badges/<id>.png
// Output: public/art/soo.png (2x2 expression sprite), public/art/dishes/<id>.png (transparent stickers), public/art/hero.jpg
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const art = join(root, 'public/art');
mkdirSync(join(art, 'dishes'), { recursive: true });
mkdirSync(join(art, 'badges'), { recursive: true });
const magick = (...a) => execFileSync('magick', a, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

const dir = process.argv[2];
if (!dir) throw new Error('give the gemini download folder');
const files = readdirSync(dir).filter((f) => f.endsWith('.png'));
const find = (name) => {
  const f = files.find((x) => x.endsWith(`-${name}.png`));
  if (!f) throw new Error(`missing ${name}`);
  return join(dir, f);
};

// Same order as the prompts in prompts.md.
const BADGES = ['heart', 'ticket', 'clapper', 'shop', 'trophy', 'megaphone', 'hourglass', 'crown', 'gift'];
const SHEETS = {
  fb_dishes_a: ['mexican', 'filipino', 'korean', 'indian', 'japanese', 'thai', 'vietnamese', 'chinese', 'middle-eastern'],
  fb_dishes_b: ['southern-us', 'dessert', 'fast-food', 'other', 'sushi', 'durian', 'ube-cake', 'samosa', 'churros'],
};

/** Cell -> sticker: flood the flat cream background to transparent from every corner, trim, square, resize. */
const isBlank = (cell) => Number(magick(cell, '-format', '%[fx:standard_deviation]', 'info:')) < 0.012;
/** Cell -> sticker (skipped if Gemini left the cell empty; returns false then). */
const sticker = (cell, dest, size, trim = true) => {
  if (isBlank(cell)) return false;
  const bg = magick(cell, '-format', '%[pixel:p{3,3}]', 'info:');
  const [w, h] = magick(cell, '-format', '%w %h', 'info:').split(' ').map(Number);
  const W = w + 4, H = h + 4; // after the 2 px border
  magick(
    cell, '-alpha', 'set', '-bordercolor', bg, '-border', '2', '-fuzz', '9%', '-fill', 'none',
    '-draw', 'color 0,0 floodfill', '-draw', `color ${W - 1},0 floodfill`, '-draw', `color 0,${H - 1} floodfill`, '-draw', `color ${W - 1},${H - 1} floodfill`,
    ...(trim ? ['-trim', '+repage'] : []), '-gravity', 'center', '-background', 'none', '-extent', '%[fx:max(w,h)]x%[fx:max(w,h)]',
    '-resize', `${size}x${size}`, '-strip', dest
  );
  return true;
};

let nDishes = 0;
for (const [sheet, ids] of Object.entries(SHEETS)) {
  const tmp = mkdtempSync(join(tmpdir(), 'fb-art-'));
  magick(find(sheet), '-crop', '3x3@', '+repage', join(tmp, 'c-%d.png'));
  ids.forEach((id, i) => {
    if (sticker(join(tmp, `c-${i}.png`), join(art, 'dishes', `${id}.png`), 128)) nDishes++;
    else console.log('empty cell, skipped', id);
  });
  rmSync(tmp, { recursive: true, force: true });
}

// Badges: one 3x3 sheet of round stickers.
{
  const badges = files.find((x) => x.endsWith('-fb_badges.png'));
  if (badges) {
    const tmp = mkdtempSync(join(tmpdir(), 'fb-badge-'));
    magick(join(dir, badges), '-crop', '3x3@', '+repage', join(tmp, 'c-%d.png'));
    BADGES.forEach((id, i) => sticker(join(tmp, `c-${i}.png`), join(art, 'badges', `${id}.png`), 128));
    rmSync(tmp, { recursive: true, force: true });
  }
}

// Mascot: four quadrants -> transparent stickers -> one 2x2 sprite (each 256 px).
{
  const tmp = mkdtempSync(join(tmpdir(), 'fb-soo-'));
  magick(find('fb_mascot'), '-crop', '2x2@', '+repage', join(tmp, 'q-%d.png'));
  for (let i = 0; i < 4; i++) if (!sticker(join(tmp, `q-${i}.png`), join(tmp, `s-${i}.png`), 256, false)) copyFileSync(join(tmp, 's-0.png'), join(tmp, `s-${i}.png`));
  magick(join(tmp, 's-0.png'), join(tmp, 's-1.png'), '+append', join(tmp, 'top.png'));
  magick(join(tmp, 's-2.png'), join(tmp, 's-3.png'), '+append', join(tmp, 'bottom.png'));
  magick(join(tmp, 'top.png'), join(tmp, 'bottom.png'), '-append', '-strip', join(art, 'soo.png'));
  // single poses for the share card
  [['happy', 0], ['wow', 1], ['cry', 2]].forEach(([name, i]) => sticker(join(tmp, `q-${i}.png`), join(art, `soo-${name}.png`), 512, false));
  rmSync(tmp, { recursive: true, force: true });
}

if (files.some((x) => x.endsWith('-fb_hero.png'))) magick(find('fb_hero'), '-gravity', 'north', '-crop', '100%x87%+0+0', '+repage', '-resize', '1400x', '-quality', '78', '-strip', join(art, 'hero.jpg'));
console.log(`dishes ${nDishes}, mascot + hero ok`);
