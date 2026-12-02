// F-07 share image (1080x1920). Plain SVG so it renders anywhere without a native image library.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { dishArtId } from '../domain/art';
import type { FanSummary } from '../domain/rules';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function wrap(text: string, max: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 4);
}

function starRow(stars: number, x: number, y: number, size: number, fill: string): string {
  let out = '';
  for (let i = 0; i < 5; i++) {
    const portion = Math.max(0, Math.min(1, stars - i));
    const cx = x + i * size * 1.15;
    out += `<text x="${cx}" y="${y}" font-size="${size}" fill="#3a2a22" opacity="0.18">★</text>`;
    if (portion > 0) out += `<svg x="${cx}" y="${y - size}" width="${size * portion}" height="${size * 1.2}" overflow="hidden"><text x="0" y="${size}" font-size="${size}" fill="${fill}">★</text></svg>`;
  }
  return out;
}

// Painted art (public/art, see tools/art) is embedded as data URIs so the SVG renders anywhere, also as an <img>.
const artCache = new Map<string, string>();
function art(file: string, mime = 'image/png'): string {
  let v = artCache.get(file);
  if (v === undefined) {
    try {
      v = `data:${mime};base64,${readFileSync(join(process.cwd(), 'public/art', file)).toString('base64')}`;
    } catch {
      v = '';
    }
    artCache.set(file, v);
  }
  return v;
}
const picture = (file: string, x: number, y: number, w: number, h: number, mime = 'image/png') => {
  const href = art(file, mime);
  return href ? `<image href="${href}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>` : '';
};

export function verdictCardSvg(c: { title: string; stars: number; cry: number; line: string; suggester?: string | null; sponsored: boolean; fans?: FanSummary | null }): string {
  const lines = wrap(`“${c.line}”`, 26);
  const cry = Math.max(1, Math.min(5, c.cry));
  const fans = c.fans;
  const fanLine = fans ? (fans.average != null ? `Fans ★${fans.average.toFixed(1)} (${fans.bites} bites)` : `Not enough bites yet (${fans.bites})`) : 'Bite Along is open';
  const titleLines = wrap(c.title, 16);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4e2"/><stop offset="1" stop-color="#ffd9b0"/></linearGradient>
    <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4e2" stop-opacity="0"/><stop offset="1" stop-color="#fff4e2"/></linearGradient>
  </defs>
  <rect width="1080" height="1920" fill="url(#bg)"/>
  ${picture('card-bg.jpg', 0, 0, 1080, 1080, 'image/jpeg')}
  <rect x="0" y="760" width="1080" height="330" fill="url(#fade)"/>
  <rect x="60" y="110" width="960" height="800" rx="48" fill="#fff8ef" fill-opacity="0.92"/>
  <text x="110" y="196" font-family="Georgia, serif" font-size="46" fill="#b8431f" letter-spacing="6">FIRST BITE VERDICT</text>
  ${c.sponsored ? `<rect x="750" y="150" width="220" height="62" rx="31" fill="#3a2a22"/><text x="860" y="192" text-anchor="middle" font-family="Helvetica, Arial" font-size="30" fill="#fff">Sponsored · #ad</text>` : ''}
  ${titleLines.map((l, i) => `<text x="110" y="${320 + i * 112}" font-family="Georgia, serif" font-weight="700" font-size="100" fill="#3a2a22">${esc(l)}</text>`).join('')}
  ${picture(`dishes/${dishArtId(c.title)}.png`, 100, 600, 300, 300)}
  ${picture(c.cry >= 4 ? 'soo-cry.png' : 'soo-happy.png', 520, 560, 440, 340)}
  ${starRow(c.stars, 80, 1080, 118, '#f2a516')}
  <text x="80" y="1190" font-family="Helvetica, Arial" font-size="48" fill="#3a2a22">Cry level ${c.cry}/5</text>
  ${Array.from({ length: cry }, (_, i) => picture('icons/drop.png', 420 + i * 62, 1142, 56, 56)).join('')}
  ${lines.map((l, i) => `<text x="80" y="${1300 + i * 74}" font-family="Georgia, serif" font-style="italic" font-size="58" fill="#3a2a22">${esc(l)}</text>`).join('')}
  <rect x="80" y="1590" width="920" height="170" rx="28" fill="#3a2a22"/>
  <text x="540" y="1662" text-anchor="middle" font-family="Helvetica, Arial" font-size="48" fill="#ffd9b0">Soo ★${c.stars.toFixed(1)} · ${esc(fanLine)}</text>
  <text x="540" y="1722" text-anchor="middle" font-family="Helvetica, Arial" font-size="32" fill="#ffd9b0" opacity="0.8">fan ratings are self-reported</text>
  ${c.suggester ? `<text x="80" y="1818" font-family="Helvetica, Arial" font-size="38" fill="#6b5446">Suggested by ${esc(c.suggester)} · Called it!</text>` : ''}
  <text x="80" y="1884" font-family="Helvetica, Arial" font-size="34" fill="#b8431f">first-bite-queue · Suggest the next bite</text>
</svg>`;
}
