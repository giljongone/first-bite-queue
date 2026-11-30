// Background work (PRD section 9.2). Each job is a plain async function over the DB so it can run
// inline in local dev and tests, or as a Render Workflows task in production (src/workflows/main.ts).
import type { Db } from '../db/db';
import { one } from '../db/db';
import { SAME_DISH, similarity } from '../domain/text';
import { summarizeBites, tongueBadge } from '../domain/rules';
import { sendWebPush } from '../server/push';
import { verdictCardSvg } from '../server/card-svg';

export async function tallyWeek(db: Db): Promise<{ closedWeekId: number | null; nextWeekId: number }> {
  const open = await one(db, `SELECT * FROM weeks WHERE status = 'open' ORDER BY id DESC LIMIT 1`);
  let closedWeekId: number | null = null;
  if (open && new Date(open.closes_at).getTime() <= Date.now()) {
    const final = await db.query(
      `SELECT s.cluster_id, c.canonical_title AS title, COUNT(v.user_id)::int AS votes
         FROM suggestions s JOIN clusters c ON c.id = s.cluster_id LEFT JOIN votes v ON v.suggestion_id = s.id
        WHERE s.week_id = $1 AND s.status <> 'hidden' GROUP BY s.cluster_id, c.canonical_title ORDER BY votes DESC LIMIT 10`,
      [open.id],
    );
    await db.query(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [`week:${open.id}:final`, JSON.stringify(final)]);
    if (process.env.DEMO_ROLLING_WEEK === 'true') {
      // Demo deployments keep the same queue for judges: record the result, then roll the deadline forward.
      const { closes } = weekWindow(new Date());
      await db.query(`UPDATE weeks SET closes_at = $2 WHERE id = $1`, [open.id, closes.toISOString()]);
      return { closedWeekId: open.id, nextWeekId: open.id };
    }
    await db.query(`UPDATE weeks SET status = 'closed' WHERE id = $1`, [open.id]);
    closedWeekId = open.id;
  }
  const still = await one(db, `SELECT id FROM weeks WHERE status = 'open' ORDER BY id DESC LIMIT 1`);
  if (still) return { closedWeekId, nextWeekId: still.id };
  const { starts, closes } = weekWindow(new Date());
  const created = await one(db, `INSERT INTO weeks (starts_at, closes_at, status) VALUES ($1, $2, 'open') RETURNING id`, [starts, closes]);
  return { closedWeekId, nextWeekId: created!.id };
}

/** Voting closes Sunday 23:59 US Eastern (PRD assumption). Uses a fixed UTC-5 offset for the demo. */
export function weekWindow(now: Date): { starts: Date; closes: Date } {
  const et = new Date(now.getTime() - 5 * 3600_000);
  const day = et.getUTCDay(); // 0 = Sunday
  const monday = new Date(Date.UTC(et.getUTCFullYear(), et.getUTCMonth(), et.getUTCDate() - ((day + 6) % 7)));
  const starts = new Date(monday.getTime() + 5 * 3600_000);
  const closes = new Date(starts.getTime() + 7 * 86400_000 - 60_000);
  return { starts, closes };
}

export async function clusterSuggestions(db: Db): Promise<{ clusters: number; reviewPairs: number }> {
  await db.query(`UPDATE clusters c SET merged_count = sub.n FROM (SELECT cluster_id, COUNT(*)::int AS n FROM suggestions WHERE status <> 'hidden' GROUP BY cluster_id) sub WHERE sub.cluster_id = c.id`);
  const clusters = await db.query(`SELECT id, canonical_title FROM clusters ORDER BY id`);
  const pairs: { a: number; b: number; aTitle: string; bTitle: string; score: number }[] = [];
  for (let i = 0; i < clusters.length; i++)
    for (let j = i + 1; j < clusters.length; j++) {
      const score = similarity(clusters[i].canonical_title, clusters[j].canonical_title);
      if (score >= 0.5 && score < SAME_DISH) pairs.push({ a: clusters[i].id, b: clusters[j].id, aTitle: clusters[i].canonical_title, bTitle: clusters[j].canonical_title, score: Math.round(score * 100) / 100 });
    }
  pairs.sort((x, y) => y.score - x.score);
  await db.query(`INSERT INTO settings (key, value) VALUES ('merge_review', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(pairs.slice(0, 20))]);
  return { clusters: clusters.length, reviewPairs: pairs.length };
}

export async function renderVerdictCard(db: Db, episodeId: number): Promise<{ bytes: number }> {
  const ep = await one(db, `SELECT e.*, v.stars, v.cry_level, v.one_liner, v.fan_summary, u.display_name AS suggester FROM episodes e JOIN verdict_cards v ON v.episode_id = e.id LEFT JOIN users u ON u.id = e.suggested_by WHERE e.id = $1`, [episodeId]);
  if (!ep) throw new Error(`episode ${episodeId} has no verdict card`);
  const svg = verdictCardSvg({ title: ep.title, stars: Number(ep.stars), cry: ep.cry_level, line: ep.one_liner, suggester: ep.suggester, sponsored: ep.sponsored, fans: ep.fan_summary });
  await db.query(`UPDATE verdict_cards SET share_svg = $2 WHERE episode_id = $1`, [episodeId, svg]);
  return { bytes: svg.length };
}

export async function biteAlongReveal(db: Db, episodeId: number): Promise<{ bites: number; badges: number }> {
  const card = await one(db, `SELECT * FROM verdict_cards WHERE episode_id = $1`, [episodeId]);
  if (!card) return { bites: 0, badges: 0 };
  const rows = await db.query(`SELECT * FROM bite_ratings WHERE episode_id = $1 ORDER BY created_at`, [episodeId]);
  const summary = summarizeBites(rows as any);
  await db.query(`UPDATE verdict_cards SET fan_summary = $2 WHERE episode_id = $1`, [episodeId, JSON.stringify(summary)]);
  let badges = 0;
  for (const r of rows) {
    if (r.cant_get || r.stars == null || r.phase !== 'blind') continue;
    const b = tongueBadge(Number(r.stars), Number(card.stars));
    if (!b) continue;
    const res = await db.query(`INSERT INTO badges (user_id, type, episode_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING user_id`, [r.user_id, b, episodeId]);
    badges += res.length;
  }
  const ep = await one(db, `SELECT suggested_by FROM episodes WHERE id = $1`, [episodeId]);
  if (ep?.suggested_by) badges += (await db.query(`INSERT INTO badges (user_id, type, episode_id) VALUES ($1, 'called_it', $2) ON CONFLICT DO NOTHING RETURNING user_id`, [ep.suggested_by, episodeId])).length;
  await renderVerdictCard(db, episodeId);
  return { bites: summary.bites, badges };
}

export type Fanout = { userIds: string[]; kind: string; text: string; link?: string };

export async function pushFanout(db: Db, msg: Fanout): Promise<{ notified: number; pushed: number; removed: number }> {
  const ids = [...new Set(msg.userIds)];
  for (const id of ids) await db.query(`INSERT INTO notifications (user_id, kind, text, link) VALUES ($1, $2, $3, $4)`, [id, msg.kind, msg.text, msg.link ?? null]);
  let pushed = 0;
  let removed = 0;
  if (ids.length) {
    const subs = await db.query(`SELECT * FROM push_subscriptions WHERE user_id = ANY($1::text[])`, [ids]);
    for (const s of subs) {
      const r = await sendWebPush(db, { endpoint: s.endpoint, keys: s.keys }, { title: 'First Bite Queue', body: msg.text, url: msg.link ?? '/' });
      if (r === 'sent') pushed++;
      if (r === 'gone') {
        await db.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [s.endpoint]);
        removed++;
      }
    }
  }
  return { notified: ids.length, pushed, removed };
}

export async function brandRequestPipeline(db: Db, input: { requestId: number; event: 'submitted' | 'accepted' | 'declined' }): Promise<{ status: string }> {
  const req = await one(db, `SELECT * FROM brand_requests WHERE id = $1`, [input.requestId]);
  if (!req) throw new Error('brand request not found');
  const creators = (await db.query(`SELECT id FROM users WHERE role = 'creator'`)).map((u) => u.id);
  if (input.event === 'submitted') {
    await pushFanout(db, { userIds: creators, kind: 'brand', text: `New First Bite request from ${req.brand_name}: ${req.product}`, link: '#/creator' });
  }
  if (input.event === 'accepted' && req.brand_user_id) {
    await pushFanout(db, { userIds: [req.brand_user_id], kind: 'brand', text: `Soo accepted your First Bite request for ${req.product}. The card will carry a Sponsored / #ad label.`, link: '#/brands' });
  }
  if (input.event === 'declined') {
    if (req.status !== 'refunded') {
      await db.query(`INSERT INTO payments (user_id, brand_request_id, type, amount_cents, provider, status) VALUES ($1, $2, 'refund', $3, 'test_mode', 'succeeded')`, [req.brand_user_id, req.id, -4900]);
      await db.query(`UPDATE brand_requests SET status = 'refunded' WHERE id = $1`, [req.id]);
    }
    if (req.brand_user_id) await pushFanout(db, { userIds: [req.brand_user_id], kind: 'brand', text: `Your request for ${req.product} was declined and the $49 fee was refunded.`, link: '#/brands' });
  }
  const after = await one(db, `SELECT status FROM brand_requests WHERE id = $1`, [input.requestId]);
  return { status: after!.status };
}

export async function demandSnapshot(db: Db, day = new Date()): Promise<{ categories: number }> {
  const d = day.toISOString().slice(0, 10);
  const rows = await db.query(
    `SELECT s.category, COUNT(*)::int AS requests FROM suggestions s WHERE s.created_at >= $1::date - INTERVAL '30 days' AND s.status <> 'hidden' GROUP BY s.category`,
    [d],
  );
  const cant = await db.query(
    `SELECT c.category, COUNT(*)::int AS n FROM bite_ratings b JOIN episodes e ON e.id = b.episode_id JOIN clusters c ON c.id = e.cluster_id WHERE b.cant_get GROUP BY c.category`,
  );
  const cantBy = new Map(cant.map((r) => [r.category, r.n]));
  for (const r of rows) {
    await db.query(
      `INSERT INTO demand_snapshots (day, category, requests, cant_get) VALUES ($1, $2, $3, $4) ON CONFLICT (day, category) DO UPDATE SET requests = EXCLUDED.requests, cant_get = EXCLUDED.cant_get`,
      [d, r.category, r.requests, cantBy.get(r.category) ?? 0],
    );
  }
  return { categories: rows.length };
}

export const JOBS = {
  'tally-week': (db: Db) => tallyWeek(db),
  'cluster-suggestions': (db: Db) => clusterSuggestions(db),
  'render-verdict-card': (db: Db, episodeId: number) => renderVerdictCard(db, episodeId),
  'bite-along-reveal': (db: Db, episodeId: number) => biteAlongReveal(db, episodeId),
  'push-fanout': (db: Db, msg: Fanout) => pushFanout(db, msg),
  'brand-request-pipeline': (db: Db, input: { requestId: number; event: 'submitted' | 'accepted' | 'declined' }) => brandRequestPipeline(db, input),
  'demand-snapshot': (db: Db) => demandSnapshot(db),
} as const;

export type JobName = keyof typeof JOBS;
