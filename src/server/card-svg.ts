// F-07 share image (1080x1920). Plain SVG so it renders anywhere without a native image library.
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

// The same rice-bowl mascot the app draws (components/ui.tsx), as plain SVG for the card.
function mascot(mood: 'happy' | 'cry', x: number, y: number, scale: number): string {
  const face =
    mood === 'cry'
      ? `<path d="M52 92q8 -6 16 0" stroke="#3a2a22" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M44 86q-3 8 0 12" stroke="#5aa7e6" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M76 86q3 8 0 12" stroke="#5aa7e6" stroke-width="4" fill="none" stroke-linecap="round"/>`
      : `<path d="M52 88q8 8 16 0" stroke="#3a2a22" stroke-width="4" fill="none" stroke-linecap="round"/>`;
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <g stroke="#d8c3b2" stroke-width="4" fill="none" stroke-linecap="round"><path d="M44 22c-6 6 6 10 0 18"/><path d="M60 14c-6 7 6 12 0 22"/><path d="M76 22c-6 6 6 10 0 18"/></g>
    <ellipse cx="60" cy="56" rx="44" ry="12" fill="#fffaf2"/>
    <path d="M16 56h88c0 30-20 46-44 46S16 86 16 56z" fill="#e2572b"/>
    <path d="M22 66h76" stroke="#f6c26b" stroke-width="5"/>
    <circle cx="46" cy="78" r="5" fill="#3a2a22"/><circle cx="74" cy="78" r="5" fill="#3a2a22"/>
    ${face}
    <circle cx="36" cy="86" r="5" fill="#f59a7a" opacity=".7"/><circle cx="84" cy="86" r="5" fill="#f59a7a" opacity=".7"/>
    <path d="M86 20l20 34M94 18l18 34" stroke="#7a5a3a" stroke-width="4" stroke-linecap="round"/>
  </g>`;
}

export function verdictCardSvg(c: { title: string; stars: number; cry: number; line: string; suggester?: string | null; sponsored: boolean; fans?: FanSummary | null }): string {
  const lines = wrap(`“${c.line}”`, 26);
  const tears = '💧'.repeat(Math.max(1, Math.min(5, c.cry)));
  const fans = c.fans;
  const fanLine = fans ? (fans.average != null ? `Fans ★${fans.average.toFixed(1)} (${fans.bites} bites)` : `Not enough bites yet (${fans.bites})`) : 'Bite Along is open';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
  <defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4e2"/><stop offset="1" stop-color="#ffd9b0"/></linearGradient></defs>
  <rect width="1080" height="1920" fill="url(#bg)"/>
  <text x="80" y="170" font-family="Georgia, serif" font-size="54" fill="#b8431f" letter-spacing="6">FIRST BITE VERDICT</text>
  ${c.sponsored ? `<rect x="760" y="120" width="240" height="70" rx="35" fill="#3a2a22"/><text x="880" y="167" text-anchor="middle" font-family="Helvetica, Arial" font-size="32" fill="#fff">Sponsored · #ad</text>` : ''}
  ${wrap(c.title, 16).map((l, i) => `<text x="80" y="${330 + i * 120}" font-family="Georgia, serif" font-weight="700" font-size="112" fill="#3a2a22">${esc(l)}</text>`).join('')}
  ${mascot(c.cry >= 4 ? 'cry' : 'happy', 730, 470, 2.2)}
  <text x="80" y="760" font-family="Helvetica, Arial" font-size="44" fill="#6b5446">Soo says</text>
  ${starRow(c.stars, 80, 900, 120, '#f2a516')}
  <text x="80" y="1020" font-family="Helvetica, Arial" font-size="48" fill="#3a2a22">Cry level ${c.cry}/5 ${tears}</text>
  ${lines.map((l, i) => `<text x="80" y="${1160 + i * 78}" font-family="Georgia, serif" font-style="italic" font-size="60" fill="#3a2a22">${esc(l)}</text>`).join('')}
  <rect x="80" y="1500" width="920" height="170" rx="28" fill="#3a2a22"/>
  <text x="540" y="1572" text-anchor="middle" font-family="Helvetica, Arial" font-size="48" fill="#ffd9b0">Soo ★${c.stars.toFixed(1)} · ${esc(fanLine)}</text>
  <text x="540" y="1632" text-anchor="middle" font-family="Helvetica, Arial" font-size="32" fill="#ffd9b0" opacity="0.8">fan ratings are self-reported</text>
  ${c.suggester ? `<text x="80" y="1770" font-family="Helvetica, Arial" font-size="40" fill="#6b5446">Suggested by ${esc(c.suggester)} · Called it!</text>` : ''}
  <text x="80" y="1850" font-family="Helvetica, Arial" font-size="36" fill="#b8431f">first-bite-queue · Suggest the next bite</text>
</svg>`;
}
