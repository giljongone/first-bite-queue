// Demo data (PRD section 12): ~200 fictional fans, ~120 suggestions, 3 fictional brands.
// Dishes are generic food names; every brand is fictional and labelled "Demo".
import type { Db } from './db';
import { one } from './db';
import { guessCategory, normalizeTitle, similarity, SAME_DISH } from '../domain/text';
import { weekWindow, biteAlongReveal, renderVerdictCard, clusterSuggestions, demandSnapshot } from '../jobs/jobs';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const FIRST = ['Maya', 'Leo', 'Ana', 'Jun', 'Priya', 'Carlos', 'Mina', 'Tom', 'Grace', 'Omar', 'Lena', 'Ravi', 'Sofia', 'Ken', 'Ivy', 'Diego', 'Hana', 'Sam', 'Nora', 'Eli', 'Zoe', 'Ben', 'Aiko', 'Luis', 'Tara'];

// [title, weight] — variants of the same dish on purpose so the merge logic has work to do.
const DISHES: [string, number][] = [
  ['Birria Tacos', 14], ['birria tacos from LA', 4], ['Tamales', 6], ['Pozole', 5], ['Elote', 4], ['Churros with chocolate', 3],
  ['Filipino Fried Chicken', 8], ['Halo-halo', 6], ['Sinigang', 5], ['Lechon', 4], ['Sisig', 3],
  ['Biryani', 5], ['Masala Dosa', 4], ['Samosa chaat', 3],
  ['Tonkotsu Ramen', 4], ['Takoyaki', 3], ['Okonomiyaki', 2],
  ['Pad Thai', 3], ['Som Tam', 2], ['Pho', 4], ['Banh Mi', 3],
  ['Soup Dumplings', 4], ['Mapo Tofu', 2], ['Hot Pot', 3],
  ['Shawarma', 3], ['Kunafa', 3], ['Falafel wrap', 2],
  ['Crawfish boil', 3], ['Texas Brisket', 3], ['Chicken and waffles', 2],
  ['Cheesecake', 2], ['Croissant', 2], ['Ube Cake', 3], ['Durian', 4], ['Natto', 3],
];

const REASONS = ['You keep saying you love sour food!', 'My mom makes it every Sunday', 'Day 2 of asking 😭', 'It changed my life, I need your reaction', 'Please Soo, my whole family is waiting', 'The ultimate first bite', '', '', ''];

export async function seedIfEmpty(db: Db) {
  const n = Number((await one(db, `SELECT COUNT(*)::int AS n FROM users`))!.n);
  if (n > 0) return false;
  await seed(db);
  return true;
}

export async function seed(db: Db) {
  const r = rng(916);
  const pickOne = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const now = Date.now();
  const iso = (msAgo: number) => new Date(now - msAgo).toISOString();
  const DAY = 86400_000;

  // demo accounts
  const demos: [string, string, string, boolean][] = [
    ['demo-fan-maya', 'Maya (fan)', 'fan', false],
    ['demo-fan-leo', 'Leo (fan)', 'fan', false],
    ['demo-member-ana', 'Ana (Soo Club member)', 'fan', true],
    ['demo-creator-soo', 'Soo & team (creator console)', 'creator', false],
    ['demo-brand-casa', 'Casa Taco Demo (brand)', 'brand', false],
  ];
  for (const [id, name, role, member] of demos) await db.query(`INSERT INTO users (id, display_name, role, is_member, created_at) VALUES ($1, $2, $3, $4, $5)`, [id, name, role, member, iso(60 * DAY)]);
  const fans: string[] = ['demo-fan-maya', 'demo-fan-leo', 'demo-member-ana'];
  for (let i = 1; i <= 200; i++) {
    const id = `fan-${String(i).padStart(3, '0')}`;
    await db.query(`INSERT INTO users (id, display_name, role, is_member, created_at) VALUES ($1, $2, 'fan', $3, $4)`, [id, `${pickOne(FIRST)} ${String.fromCharCode(65 + Math.floor(r() * 26))}.`, r() < 0.06, iso(Math.floor(r() * 90) * DAY)]);
    fans.push(id);
  }
  const crowd = fans.filter((id) => !id.startsWith('demo-'));
  await db.query(`INSERT INTO users (id, display_name, role) VALUES ('brand-manila', 'Manila Bites Demo', 'brand'), ('brand-spice', 'Spice Route Demo', 'brand')`);

  // weeks: 3 closed + the current open one
  const cur = weekWindow(new Date());
  const weekIds: number[] = [];
  for (let k = 3; k >= 1; k--) {
    const s = new Date(cur.starts.getTime() - k * 7 * DAY);
    const w = await one(db, `INSERT INTO weeks (starts_at, closes_at, status) VALUES ($1, $2, 'closed') RETURNING id`, [s.toISOString(), new Date(s.getTime() + 7 * DAY - 60_000).toISOString()]);
    weekIds.push(w!.id);
  }
  const open = await one(db, `INSERT INTO weeks (starts_at, closes_at, status) VALUES ($1, $2, 'open') RETURNING id`, [cur.starts.toISOString(), cur.closes.toISOString()]);
  const openWeek = open!.id as number;

  // clusters + suggestions
  const clusters: { id: number; title: string }[] = [];
  const clusterFor = async (title: string) => {
    const hit = clusters.find((c) => similarity(title, c.title) >= SAME_DISH);
    if (hit) return hit.id;
    const c = await one(db, `INSERT INTO clusters (canonical_title, norm_key, category) VALUES ($1, $2, $3) RETURNING id`, [title, normalizeTitle(title), guessCategory(title)]);
    clusters.push({ id: c!.id, title });
    return c!.id as number;
  };
  const addSuggestion = async (weekId: number, userId: string, title: string, agoMs: number, status = 'active') => {
    const cid = await clusterFor(title);
    const s = await one(db, `INSERT INTO suggestions (week_id, user_id, title, reason, category, cluster_id, status, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [weekId, userId, title, pickOne(REASONS) || null, guessCategory(title), cid, status, iso(agoMs)]);
    return { id: s!.id as number, cid };
  };

  // older suggestions (31-60 days ago) so the brand board can show month-over-month change
  for (let i = 0; i < 70; i++) {
    const [title] = DISHES[Math.floor(r() * DISHES.length)];
    if (/birria|tamal|pozole/i.test(title) && r() < 0.5) continue; // Mexican demand grows this month
    await addSuggestion(weekIds[0], pickOne(crowd), title, (31 + Math.floor(r() * 29)) * DAY, 'filmed');
  }

  // past episodes with Soo's verdicts and fan Bite Along ratings
  const past: [string, number, number, string, number][] = [
    ['Chicken Adobo', 4.5, 4, 'Sour, salty, garlicky — and it hugged me back.', 3.8],
    ['Pani Puri', 4.0, 5, 'Tiny flavor bombs. I cried twice and asked for more.', 4.3],
    ['Mango Sticky Rice', 5.0, 2, 'Warm rice, cold mango, perfect harmony.', 4.6],
  ];
  const lines = ['Way better than I expected', 'Too sour for me honestly', 'My grandma makes it better lol', 'I cried like Soo did', 'Perfect comfort food', 'The crunch!!', 'Not my thing but fun to try', 'Ate it twice this week'];
  for (let k = 0; k < past.length; k++) {
    const [title, stars, cry, line, fanMean] = past[k];
    const suggester = k === 0 ? 'demo-fan-maya' : pickOne(crowd);
    const sug = await addSuggestion(weekIds[k], suggester, title, (21 - k * 7) * DAY + 3 * DAY, 'filmed');
    const pickedAt = iso((21 - k * 7) * DAY);
    const pubAt = iso((21 - k * 7) * DAY - 4 * DAY);
    const ep = await one(db, `INSERT INTO episodes (cluster_id, week_id, title, suggested_by, video_url, picked_at, published_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`, [sug.cid, weekIds[k], title, suggester, 'https://www.youtube.com/@lovesoostrong', pickedAt, pubAt]);
    const bites = 40 + Math.floor(r() * 50);
    const used = new Set<string>();
    for (let b = 0; b < bites; b++) {
      const u = pickOne(crowd);
      if (used.has(u)) continue;
      used.add(u);
      const cant = r() < 0.08;
      const st = Math.max(1, Math.min(5, Math.round((fanMean + (r() - 0.5) * 2.4) * 2) / 2));
      await db.query(`INSERT INTO bite_ratings (episode_id, user_id, stars, cry_level, one_liner, phase, cant_get, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`, [ep!.id, u, cant ? null : st, cant ? null : 1 + Math.floor(r() * 5), cant ? null : r() < 0.6 ? pickOne(lines) : null, r() < 0.8 ? 'blind' : 'after_video', cant, iso((21 - k * 7) * DAY - Math.floor(r() * 5) * DAY)]);
    }
    await db.query(`INSERT INTO verdict_cards (episode_id, stars, cry_level, one_liner, published_at) VALUES ($1, $2, $3, $4, $5)`, [ep!.id, stars, cry, line, pubAt]);
    await biteAlongReveal(db, ep!.id);
    await renderVerdictCard(db, ep!.id);
  }

  // this week's picked episode: Bite Along is open and still blind
  const birria = await addSuggestion(weekIds[2], 'demo-fan-leo', 'Birria Tacos', 6 * DAY, 'picked');
  const openEp = await one(db, `INSERT INTO episodes (cluster_id, week_id, title, suggested_by, picked_at) VALUES ($1, $2, 'Birria Tacos', 'demo-fan-leo', $3) RETURNING id`, [birria.cid, weekIds[2], iso(1 * DAY)]);
  for (let b = 0; b < 38; b++) {
    const u = crowd[10 + b * 3];
    await db.query(`INSERT INTO bite_ratings (episode_id, user_id, stars, cry_level, one_liner, phase, cant_get) VALUES ($1, $2, $3, $4, $5, 'blind', $6) ON CONFLICT DO NOTHING`, [openEp!.id, u, b % 9 === 0 ? null : 3 + (b % 3) * 0.5, b % 9 === 0 ? null : 2 + (b % 4), b % 9 === 0 ? null : pickOne(lines), b % 9 === 0]);
  }

  // current week queue with votes
  const current: { id: number; cid: number }[] = [];
  for (let i = 0; i < 120; i++) {
    const total = DISHES.reduce((s, d) => s + d[1], 0);
    let x = r() * total;
    let title = DISHES[0][0];
    for (const [t, w] of DISHES) {
      x -= w;
      if (x <= 0) {
        title = t;
        break;
      }
    }
    if (/birria/i.test(title) && r() < 0.3) title = 'Birria ramen';
    current.push(await addSuggestion(openWeek, pickOne(crowd), title, Math.floor(r() * 6) * DAY + Math.floor(r() * 20) * 3600_000));
  }
  for (const u of crowd) {
    const nv = Math.floor(r() * 6);
    for (let k = 0; k < nv; k++) {
      const s = current[Math.floor(Math.pow(r(), 1.8) * current.length)];
      await db.query(`INSERT INTO votes (user_id, suggestion_id, week_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [u, s.id, openWeek]);
    }
  }

  // brands
  const manila = await one(db, `INSERT INTO brand_requests (brand_user_id, brand_name, contact, category, product, desired_week, budget_cents, status, created_at) VALUES ('brand-manila', 'Manila Bites Demo', 'partners@manilabites.invalid', 'Filipino', 'Ube Halo-halo Cup', 'next week', 150000, 'pending', $1) RETURNING id`, [iso(2 * DAY)]);
  const spice = await one(db, `INSERT INTO brand_requests (brand_user_id, brand_name, contact, category, product, desired_week, budget_cents, status, created_at) VALUES ('brand-spice', 'Spice Route Demo', 'hello@spiceroute.invalid', 'Indian', 'Smoky Butter Chicken Kit', 'this month', 220000, 'accepted', $1) RETURNING id`, [iso(9 * DAY)]);
  for (const [uid, rid] of [['brand-manila', manila!.id], ['brand-spice', spice!.id]] as const) {
    const p = await one(db, `INSERT INTO payments (user_id, brand_request_id, type, amount_cents, provider, status) VALUES ($1, $2, 'brand_fee', 4900, 'test_mode', 'succeeded') RETURNING id`, [uid, rid]);
    await db.query(`UPDATE brand_requests SET fee_payment_id = $2 WHERE id = $1`, [rid, p!.id]);
  }
  await db.query(`INSERT INTO payments (user_id, brand_request_id, type, amount_cents, provider, status) VALUES ('brand-spice', $1, 'sponsorship', 220000, 'test_mode', 'succeeded')`, [spice!.id]);
  const members = await db.query(`SELECT id FROM users WHERE is_member`);
  for (const m of members) await db.query(`INSERT INTO payments (user_id, type, amount_cents, provider, status) VALUES ($1, 'subscription', 499, 'test_mode', 'succeeded')`, [m.id]);

  await db.query(`INSERT INTO notifications (user_id, kind, text, link) VALUES ('demo-fan-leo', 'picked', 'Soo picked YOUR suggestion: Birria Tacos!', $1)`, [`#/episode/${openEp!.id}`]);
  await clusterSuggestions(db);
  await demandSnapshot(db);
}
