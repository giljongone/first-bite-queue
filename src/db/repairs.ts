// One-time data repairs, each recorded in `settings` so it runs once per database.
import type { Db } from './db';
import { one } from './db';
import { normalizeTitle } from '../domain/text';
import { renderVerdictCard } from '../jobs/jobs';

type Repair = { key: string; why: string; run: (db: Db) => Promise<Record<string, number>> };

const REPAIRS: Repair[] = [
  {
    // On 2026-11-30 a deploy ran the test suite during the Render build with the service's real
    // RENDER_API_KEY, so tests started real Workflows runs against the demo database for about
    // ten seconds (03:46 UTC). Those runs left test notifications in two demo inboxes and failed
    // job rows in the creator dashboard. Tests can no longer do this (see vitest.config.ts).
    key: 'repair:2026-11-30-build-test-leak',
    why: 'remove notifications and job rows created by the leaked test run',
    run: async (db) => {
      const from = '2026-11-30T03:45:00Z';
      const to = '2026-11-30T03:48:00Z';
      const n = await db.query(`DELETE FROM notifications WHERE created_at >= $1 AND created_at < $2 RETURNING id`, [from, to]);
      const j = await db.query(`DELETE FROM job_runs WHERE mode = 'render-worker' AND created_at >= $1 AND created_at < $2 RETURNING id`, [from, to]);
      return { notifications: n.length, jobRuns: j.length };
    },
  },
  {
    // Demo data must not use real brand or product names. The first seed listed a fast-food
    // chain's trademarked product as a dish; rename it to the generic dish.
    key: 'repair:2026-11-30-generic-dish-name',
    why: 'replace a trademarked product name in the seed with a generic dish name',
    run: async (db) => {
      const from = 'Jollibee Chickenjoy';
      const to = 'Filipino Fried Chicken';
      const c = await db.query(`UPDATE clusters SET canonical_title = $2, norm_key = $3 WHERE canonical_title = $1 RETURNING id`, [from, to, normalizeTitle(to)]);
      const s = await db.query(`UPDATE suggestions SET title = $2 WHERE title = $1 RETURNING id`, [from, to]);
      const e = await db.query(`UPDATE episodes SET title = $2 WHERE title = $1 RETURNING id`, [from, to]);
      return { clusters: c.length, suggestions: s.length, episodes: e.length };
    },
  },
  {
    // Share cards are stored when a verdict is published; redraw the existing ones after the
    // card gained the mascot so every card looks the same.
    key: 'repair:2026-11-30-redraw-cards-with-mascot',
    why: 'redraw stored share cards with the current design',
    run: async (db) => {
      const eps = await db.query(`SELECT episode_id FROM verdict_cards ORDER BY episode_id`);
      for (const e of eps) await renderVerdictCard(db, Number(e.episode_id));
      return { cards: eps.length };
    },
  },
  {
    // The share card now uses the painted art (mascot, dish sticker, picnic-cloth background).
    key: 'repair:2026-12-02-redraw-cards-with-painted-art',
    why: 'redraw stored share cards with the painted art',
    run: async (db) => {
      const eps = await db.query(`SELECT episode_id FROM verdict_cards ORDER BY episode_id`);
      for (const e of eps) await renderVerdictCard(db, Number(e.episode_id));
      return { cards: eps.length };
    },
  },
];

export async function runRepairs(db: Db): Promise<void> {
  for (const r of REPAIRS) {
    if (await one(db, `SELECT 1 FROM settings WHERE key = $1`, [r.key])) continue;
    const result = await r.run(db);
    await db.query(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [r.key, JSON.stringify({ at: new Date().toISOString(), why: r.why, ...result })]);
    console.log(`[repair] ${r.key}`, result);
  }
}
