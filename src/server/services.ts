// Business operations behind the HTTP routes. Every function takes the DB first so tests can use PGlite.
import type { Db } from '../db/db';
import { one, type Row } from '../db/db';
import { findSimilar, guessCategory, normalizeTitle, SAME_DISH, similarity, CATEGORIES } from '../domain/text';
import { LIMITS, PRICES, rank, summarizeBites, type FanSummary } from '../domain/rules';
import { dispatch } from '../jobs/dispatch';
import { tallyWeek } from '../jobs/jobs';
import { seed } from '../db/seed';
import { testModePayments } from './payments';

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export type User = { id: string; display_name: string; role: 'fan' | 'creator' | 'brand' | 'admin'; is_member: boolean };

export async function currentWeek(db: Db) {
  let w = await one(db, `SELECT * FROM weeks WHERE status = 'open' ORDER BY id DESC LIMIT 1`);
  // Close an expired week on the first request after the deadline instead of waiting for the cron run.
  if (!w || new Date(w.closes_at).getTime() <= Date.now()) {
    await tallyWeek(db);
    w = await one(db, `SELECT * FROM weeks WHERE status = 'open' ORDER BY id DESC LIMIT 1`);
  }
  return w!;
}

export async function getUser(db: Db, id: string | undefined): Promise<User | null> {
  if (!id) return null;
  return ((await one(db, `SELECT id, display_name, role, is_member FROM users WHERE id = $1`, [id])) as User) ?? null;
}

export async function ranking(db: Db, viewer: User | null, limit = 20) {
  const week = await currentWeek(db);
  const rows = await db.query(
    `SELECT c.id AS cluster_id, c.canonical_title AS title, c.category,
            COUNT(DISTINCT v.user_id)::int AS votes, COUNT(DISTINCT s.id)::int AS suggestions,
            BOOL_OR(s.pinned) AS pinned, MIN(s.created_at)::text AS first_at, MIN(s.id) AS top_suggestion_id
       FROM suggestions s JOIN clusters c ON c.id = s.cluster_id LEFT JOIN votes v ON v.suggestion_id = s.id
      WHERE s.week_id = $1 AND s.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM episodes fe WHERE fe.cluster_id = c.id AND fe.published_at IS NULL)
      GROUP BY c.id, c.canonical_title, c.category`,
    [week.id],
  );
  const ranked = rank(rows as any).slice(0, limit);
  const mine = viewer ? new Set((await db.query(`SELECT s.cluster_id FROM votes v JOIN suggestions s ON s.id = v.suggestion_id WHERE v.user_id = $1 AND v.week_id = $2`, [viewer.id, week.id])).map((r) => r.cluster_id)) : new Set();
  const myVotes = viewer ? Number((await one(db, `SELECT COUNT(*)::int AS n FROM votes WHERE user_id = $1 AND week_id = $2`, [viewer.id, week.id]))!.n) : 0;
  return {
    week: { id: week.id, closesAt: week.closes_at },
    votesLeft: viewer ? Math.max(0, LIMITS.votesPerWeek - myVotes) : LIMITS.votesPerWeek,
    items: ranked.map((r: any, i) => ({ ...r, rank: i + 1, votedByMe: mine.has(r.cluster_id) })),
  };
}

/** A dish Soo has picked but not yet reviewed ("filming now"). It leaves the queue: no more votes or suggestions for it. */
async function filmingEpisode(db: Db, clusterId: number) {
  return one(db, `SELECT id, title FROM episodes WHERE cluster_id = $1 AND published_at IS NULL ORDER BY id DESC LIMIT 1`, [clusterId]);
}

export async function similarSuggestions(db: Db, title: string) {
  const week = await currentWeek(db);
  const pool = await db.query(`SELECT DISTINCT ON (c.id) c.id AS cluster_id, c.canonical_title AS title, s.id AS suggestion_id FROM suggestions s JOIN clusters c ON c.id = s.cluster_id WHERE s.week_id = $1 AND s.status = 'active' AND NOT EXISTS (SELECT 1 FROM episodes fe WHERE fe.cluster_id = c.id AND fe.published_at IS NULL) ORDER BY c.id, s.id`, [week.id]);
  const filmingPool = await db.query(`SELECT id AS episode_id, title FROM episodes WHERE published_at IS NULL`);
  const short = title.trim().length < 3;
  return {
    category: guessCategory(title),
    similar: short ? [] : findSimilar(title, pool as any[]),
    filming: short ? null : (findSimilar(title, filmingPool as any[])[0] ?? null),
  };
}

export async function suggest(db: Db, user: User, input: { title: string; reason?: string; category?: string }) {
  const title = (input.title ?? '').trim();
  const reason = (input.reason ?? '').trim();
  if (!title || title.length > LIMITS.titleMax) throw new AppError(400, 'bad_title', `Name the dish in 1–${LIMITS.titleMax} characters.`);
  if (reason.length > LIMITS.reasonMax) throw new AppError(400, 'bad_reason', `Keep the reason under ${LIMITS.reasonMax} characters.`);
  const week = await currentWeek(db);
  const used = Number((await one(db, `SELECT COUNT(*)::int AS n FROM suggestions WHERE user_id = $1 AND week_id = $2`, [user.id, week.id]))!.n);
  const cap = user.is_member ? LIMITS.suggestionsPerWeek.member : LIMITS.suggestionsPerWeek.free;
  if (used >= cap) throw new AppError(429, 'suggestion_limit', `You've used your ${cap} suggestions this week.${user.is_member ? '' : ' Soo Club members get 10.'}`);
  const category = (CATEGORIES as readonly string[]).includes(input.category ?? '') ? input.category! : guessCategory(title);
  const key = normalizeTitle(title);
  const clusters = await db.query(`SELECT id, canonical_title FROM clusters`);
  let best: { id: number; score: number } | null = null;
  for (const c of clusters) {
    const score = similarity(title, c.canonical_title);
    if (score >= SAME_DISH && (!best || score > best.score)) best = { id: c.id, score };
  }
  if (best) {
    const f = await filmingEpisode(db, best.id);
    if (f) throw new AppError(409, 'filming', `Soo is already trying ${f.title} this week. Rate it blind and bite along instead of suggesting it again.`);
  }
  const clusterId = best ? best.id : (await one(db, `INSERT INTO clusters (canonical_title, norm_key, category) VALUES ($1, $2, $3) RETURNING id`, [title, key, category]))!.id;
  const s = await one(db, `INSERT INTO suggestions (week_id, user_id, title, reason, category, cluster_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`, [week.id, user.id, title, reason || null, category, clusterId]);
  await dispatch(db, 'cluster-suggestions');
  return { suggestion: s, merged: Boolean(best) };
}

export async function vote(db: Db, user: User, clusterId: number) {
  const week = await currentWeek(db);
  if (await filmingEpisode(db, clusterId)) throw new AppError(409, 'filming', 'Soo is already trying this one this week. Bite along instead of voting.');
  const target = await one(db, `SELECT id FROM suggestions WHERE cluster_id = $1 AND week_id = $2 AND status = 'active' ORDER BY id LIMIT 1`, [clusterId, week.id]);
  if (!target) throw new AppError(404, 'not_found', 'That suggestion is not in this week’s queue.');
  const already = await one(db, `SELECT 1 FROM votes v JOIN suggestions s ON s.id = v.suggestion_id WHERE v.user_id = $1 AND s.cluster_id = $2 AND v.week_id = $3`, [user.id, clusterId, week.id]);
  if (already) return ranking(db, user);
  const used = Number((await one(db, `SELECT COUNT(*)::int AS n FROM votes WHERE user_id = $1 AND week_id = $2`, [user.id, week.id]))!.n);
  if (used >= LIMITS.votesPerWeek) throw new AppError(429, 'vote_limit', `You have used all ${LIMITS.votesPerWeek} votes this week.`);
  await db.query(`INSERT INTO votes (user_id, suggestion_id, week_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, [user.id, target.id, week.id]);
  return ranking(db, user);
}

export async function unvote(db: Db, user: User, clusterId: number) {
  const week = await currentWeek(db);
  await db.query(`DELETE FROM votes v USING suggestions s WHERE s.id = v.suggestion_id AND v.user_id = $1 AND s.cluster_id = $2 AND v.week_id = $3`, [user.id, clusterId, week.id]);
  return ranking(db, user);
}

export async function report(db: Db, _user: User, clusterId: number) {
  await db.query(`UPDATE suggestions SET reports = reports + 1 WHERE cluster_id = $1`, [clusterId]);
  await db.query(`UPDATE suggestions SET status = 'hidden' WHERE cluster_id = $1 AND reports >= 3 AND status = 'active'`, [clusterId]);
  return { ok: true };
}

function fansVisible(card: any): boolean {
  return Boolean(card?.published_at);
}

export async function episodes(db: Db, viewer: User | null) {
  const rows = await db.query(
    `SELECT e.id, e.title, e.sponsored, e.picked_at, e.published_at, e.video_url, c.category, u.display_name AS suggester,
            v.stars, v.cry_level, v.one_liner, v.fan_summary,
            (SELECT COUNT(*)::int FROM bite_ratings b WHERE b.episode_id = e.id AND NOT b.cant_get) AS bites
       FROM episodes e LEFT JOIN verdict_cards v ON v.episode_id = e.id LEFT JOIN clusters c ON c.id = e.cluster_id LEFT JOIN users u ON u.id = e.suggested_by
      ORDER BY COALESCE(e.published_at, e.picked_at) DESC`,
  );
  const mine = viewer ? new Map((await db.query(`SELECT episode_id, stars, cant_get, phase FROM bite_ratings WHERE user_id = $1`, [viewer.id])).map((r) => [r.episode_id, r])) : new Map();
  return rows.map((r): Row => ({ ...r, stars: r.stars == null ? null : Number(r.stars), myBite: mine.get(r.id) ?? null, fan_summary: r.published_at ? r.fan_summary : null }));
}

export async function episodeDetail(db: Db, viewer: User | null, id: number) {
  const list = await episodes(db, viewer);
  const ep = list.find((e) => e.id === id);
  if (!ep) throw new AppError(404, 'not_found', 'No such episode.');
  let fans: FanSummary | null = null;
  if (ep.published_at) {
    const rows = await db.query(`SELECT * FROM bite_ratings WHERE episode_id = $1`, [id]);
    fans = summarizeBites(rows as any);
  }
  const badges = viewer ? await db.query(`SELECT type FROM badges WHERE user_id = $1 AND episode_id = $2`, [viewer.id, id]) : [];
  return { ...ep, fans, myBadges: badges.map((b) => b.type), biteClosesAt: ep.published_at ? new Date(new Date(ep.published_at).getTime() + 7 * 86400_000).toISOString() : null };
}

export async function biteAlong(db: Db, user: User, episodeId: number, input: { stars?: number; cry_level?: number; one_liner?: string; cant_get?: boolean }) {
  const ep = await one(db, `SELECT e.*, v.published_at AS card_published FROM episodes e LEFT JOIN verdict_cards v ON v.episode_id = e.id WHERE e.id = $1`, [episodeId]);
  if (!ep) throw new AppError(404, 'not_found', 'No such episode.');
  const published = ep.card_published ? new Date(ep.card_published) : null;
  if (published && Date.now() > published.getTime() + 7 * 86400_000) throw new AppError(409, 'closed', 'Bite Along for this episode has closed.');
  const phase = published ? 'after_video' : 'blind';
  const cant = Boolean(input.cant_get);
  const stars = cant ? null : Number(input.stars);
  const cry = cant ? null : Number(input.cry_level);
  const line = (input.one_liner ?? '').trim();
  if (!cant && (!(stars! >= 1 && stars! <= 5) || !(cry! >= 1 && cry! <= 5))) throw new AppError(400, 'bad_rating', 'Pick 1–5 stars and a cry level 1–5.');
  if (line.length > LIMITS.biteLineMax) throw new AppError(400, 'bad_line', `Keep it under ${LIMITS.biteLineMax} characters.`);
  const inserted = await db.query(
    `INSERT INTO bite_ratings (episode_id, user_id, stars, cry_level, one_liner, phase, cant_get) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (episode_id, user_id) DO NOTHING RETURNING id`,
    [episodeId, user.id, stars, cry, line || null, phase, cant],
  );
  if (!inserted.length) throw new AppError(409, 'already_rated', 'You already rated this one — one bite per account.');
  if (published) await dispatch(db, 'bite-along-reveal', episodeId);
  return { ok: true, phase };
}

// ---- creator ----

export async function creatorQueue(db: Db) {
  const r = await ranking(db, null, 10);
  const groups = await db.query(
    `SELECT s.cluster_id, json_agg(json_build_object('title', s.title, 'reason', s.reason, 'by', u.display_name) ORDER BY s.id) AS items
       FROM suggestions s JOIN users u ON u.id = s.user_id WHERE s.week_id = $1 AND s.status = 'active' GROUP BY s.cluster_id`,
    [r.week.id],
  );
  const byCluster = new Map(groups.map((g) => [g.cluster_id, g.items]));
  const review = await one(db, `SELECT value FROM settings WHERE key = 'merge_review'`);
  return { ...r, items: r.items.map((i: any) => ({ ...i, merged: byCluster.get(i.cluster_id) ?? [] })), mergeReview: review?.value ?? [] };
}

export async function pick(db: Db, creator: User, clusterId: number) {
  const week = await currentWeek(db);
  const c = await one(db, `SELECT * FROM clusters WHERE id = $1`, [clusterId]);
  if (!c) throw new AppError(404, 'not_found', 'No such suggestion.');
  if (await filmingEpisode(db, clusterId)) throw new AppError(409, 'already_filming', 'This dish is already picked and waiting for its verdict card.');
  const first = await one(db, `SELECT user_id FROM suggestions WHERE cluster_id = $1 AND week_id = $2 ORDER BY id LIMIT 1`, [clusterId, week.id]);
  const ep = await one(db, `INSERT INTO episodes (cluster_id, week_id, title, suggested_by) VALUES ($1, $2, $3, $4) RETURNING *`, [clusterId, week.id, c.canonical_title, first?.user_id ?? null]);
  await db.query(`UPDATE suggestions SET status = 'picked' WHERE cluster_id = $1 AND week_id = $2`, [clusterId, week.id]);
  const suggesters = (await db.query(`SELECT DISTINCT user_id FROM suggestions WHERE cluster_id = $1`, [clusterId])).map((r) => r.user_id);
  const voters = (await db.query(`SELECT DISTINCT v.user_id FROM votes v JOIN suggestions s ON s.id = v.suggestion_id WHERE s.cluster_id = $1`, [clusterId])).map((r) => r.user_id);
  await dispatch(db, 'push-fanout', { userIds: suggesters, kind: 'picked', text: `Soo picked YOUR suggestion: ${c.canonical_title}!`, link: `#/episode/${ep!.id}` });
  await dispatch(db, 'push-fanout', { userIds: voters.filter((v) => !suggesters.includes(v)), kind: 'bite_along', text: `Soo is trying ${c.canonical_title} this week. Bite along?`, link: `#/episode/${ep!.id}` });
  return ep;
}

export async function publishVerdict(db: Db, creator: User, episodeId: number, input: { stars: number; cry_level: number; one_liner: string; video_url?: string }) {
  const ep = await one(db, `SELECT * FROM episodes WHERE id = $1`, [episodeId]);
  if (!ep) throw new AppError(404, 'not_found', 'No such episode.');
  const stars = Math.round(Number(input.stars) * 2) / 2;
  const cry = Math.round(Number(input.cry_level));
  if (!(stars >= 1 && stars <= 5) || !(cry >= 1 && cry <= 5) || !input.one_liner?.trim()) throw new AppError(400, 'bad_card', 'Stars 1–5, cry level 1–5 and a one-liner are required.');
  await db.query(
    `INSERT INTO verdict_cards (episode_id, stars, cry_level, one_liner) VALUES ($1, $2, $3, $4) ON CONFLICT (episode_id) DO UPDATE SET stars = EXCLUDED.stars, cry_level = EXCLUDED.cry_level, one_liner = EXCLUDED.one_liner`,
    [episodeId, stars, cry, input.one_liner.trim().slice(0, 140)],
  );
  await db.query(`UPDATE episodes SET published_at = now(), video_url = COALESCE($2, video_url) WHERE id = $1`, [episodeId, input.video_url || null]);
  await db.query(`UPDATE suggestions SET status = 'filmed' WHERE cluster_id = $1 AND status = 'picked'`, [ep.cluster_id]);
  await dispatch(db, 'bite-along-reveal', episodeId);
  const audience = (await db.query(`SELECT DISTINCT user_id FROM bite_ratings WHERE episode_id = $1 UNION SELECT DISTINCT s.user_id FROM suggestions s WHERE s.cluster_id = $2`, [episodeId, ep.cluster_id])).map((r) => r.user_id);
  await dispatch(db, 'push-fanout', { userIds: audience, kind: 'card', text: `New First Bite: ${ep.title} · Cry level ${cry}. See how your bite compares!`, link: `#/episode/${episodeId}` });
  return episodeDetail(db, creator, episodeId);
}

export async function dashboard(db: Db) {
  const week = await currentWeek(db);
  const q = async (sql: string, p: unknown[] = []) => Number((await one(db, sql, p))!.n);
  const revenue = await db.query(`SELECT type, SUM(amount_cents)::int AS cents, COUNT(*)::int AS n FROM payments WHERE status = 'succeeded' GROUP BY type`);
  const jobs = await db.query(`SELECT task, mode, status, created_at FROM job_runs ORDER BY id DESC LIMIT 12`);
  return {
    demo: demoMode(),
    suggestionsThisWeek: await q(`SELECT COUNT(*)::int AS n FROM suggestions WHERE week_id = $1`, [week.id]),
    votesThisWeek: await q(`SELECT COUNT(*)::int AS n FROM votes WHERE week_id = $1`, [week.id]),
    members: await q(`SELECT COUNT(*)::int AS n FROM users WHERE is_member`),
    fans: await q(`SELECT COUNT(*)::int AS n FROM users WHERE role = 'fan'`),
    revenue,
    jobs,
  };
}

// ---- money (test mode) ----

export async function joinClub(db: Db, user: User) {
  if (user.is_member) return { ok: true, already: true };
  const pay = await testModePayments.charge(db, { userId: user.id, type: 'subscription', amountCents: PRICES.clubMonthlyCents });
  await db.query(`UPDATE users SET is_member = TRUE WHERE id = $1`, [user.id]);
  return { ok: true, payment: pay };
}

export async function leaveClub(db: Db, user: User) {
  await db.query(`UPDATE users SET is_member = FALSE WHERE id = $1`, [user.id]);
  return { ok: true };
}

export async function pinSuggestion(db: Db, user: User, clusterId: number) {
  const own = await one(db, `SELECT id FROM suggestions WHERE cluster_id = $1 AND user_id = $2 AND status = 'active'`, [clusterId, user.id]);
  if (!own) throw new AppError(403, 'not_yours', 'You can only pin your own suggestion.');
  const pay = await testModePayments.charge(db, { userId: user.id, type: 'pin', amountCents: PRICES.pinCents });
  await db.query(`UPDATE suggestions SET pinned = TRUE WHERE id = $1`, [own.id]);
  return { ok: true, payment: pay };
}

// ---- brands ----

export async function demandBoard(db: Db) {
  const now = await db.query(`SELECT category, COUNT(*)::int AS n FROM suggestions WHERE created_at >= now() - INTERVAL '30 days' AND status <> 'hidden' GROUP BY category`);
  const prev = await db.query(`SELECT category, COUNT(*)::int AS n FROM suggestions WHERE created_at >= now() - INTERVAL '60 days' AND created_at < now() - INTERVAL '30 days' AND status <> 'hidden' GROUP BY category`);
  const prevBy = new Map(prev.map((r) => [r.category, r.n]));
  const cant = await db.query(`SELECT c.category, COUNT(*)::int AS n FROM bite_ratings b JOIN episodes e ON e.id = b.episode_id JOIN clusters c ON c.id = e.cluster_id WHERE b.cant_get GROUP BY c.category`);
  const cantBy = new Map(cant.map((r) => [r.category, r.n]));
  const fanAvg = await db.query(`SELECT c.category, ROUND(AVG(b.stars)::numeric, 1)::float AS avg, COUNT(*)::int AS n FROM bite_ratings b JOIN episodes e ON e.id = b.episode_id JOIN clusters c ON c.id = e.cluster_id WHERE NOT b.cant_get GROUP BY c.category`);
  const avgBy = new Map(fanAvg.map((r) => [r.category, r]));
  const top = await db.query(
    `SELECT c.category, c.canonical_title AS title, COUNT(v.user_id)::int AS votes FROM clusters c JOIN suggestions s ON s.cluster_id = c.id LEFT JOIN votes v ON v.suggestion_id = s.id
      WHERE s.created_at >= now() - INTERVAL '30 days' GROUP BY c.category, c.canonical_title ORDER BY votes DESC`,
  );
  const categories = now
    .map((r) => {
      const p = prevBy.get(r.category) ?? 0;
      const a = avgBy.get(r.category);
      return {
        category: r.category,
        requests: r.n,
        change: p ? Math.round(((r.n - p) / p) * 100) : null,
        cantGet: cantBy.get(r.category) ?? 0,
        fanAverage: a && a.n >= LIMITS.minBitesForAverage ? a.avg : null,
        examples: top.filter((t) => t.category === r.category).slice(0, 5).map((t) => t.title),
      };
    })
    .sort((a, b) => b.requests - a.requests);
  return { categories, research: { comments: 916, menuRequests: 29, videos: 7, repeatedAcross: 5, note: 'Comment study of 7 LOVE SOO videos, Nov 2026 (team research).' } };
}

export async function brandRequest(db: Db, user: User, input: { brand_name: string; contact: string; category: string; product: string; desired_week?: string; budget: number }) {
  const need = ['brand_name', 'contact', 'category', 'product'] as const;
  for (const k of need) if (!String((input as any)[k] ?? '').trim()) throw new AppError(400, 'missing', `Please fill in ${k.replace('_', ' ')}.`);
  if (!(CATEGORIES as readonly string[]).includes(input.category)) throw new AppError(400, 'bad_category', 'Pick a category from the list.');
  const budget = Math.round(Number(input.budget) * 100);
  if (!(budget > 0)) throw new AppError(400, 'bad_budget', 'Enter a budget in US dollars.');
  const req = await one(
    db,
    `INSERT INTO brand_requests (brand_user_id, brand_name, contact, category, product, desired_week, budget_cents, status) VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending') RETURNING *`,
    [user.id, input.brand_name.trim(), input.contact.trim(), input.category, input.product.trim(), input.desired_week || null, budget],
  );
  const pay = await testModePayments.charge(db, { userId: user.id, type: 'brand_fee', amountCents: PRICES.brandFeeCents, brandRequestId: req!.id });
  await db.query(`UPDATE brand_requests SET fee_payment_id = $2 WHERE id = $1`, [req!.id, pay.id]);
  await dispatch(db, 'brand-request-pipeline', { requestId: req!.id, event: 'submitted' });
  return { request: req, payment: pay };
}

export async function brandRequests(db: Db, user: User) {
  const where = user.role === 'brand' ? `WHERE brand_user_id = $1` : '';
  return db.query(`SELECT * FROM brand_requests ${where} ORDER BY id DESC`, user.role === 'brand' ? [user.id] : []);
}

export async function decideBrandRequest(db: Db, _creator: User, id: number, decision: 'accepted' | 'declined', note?: string) {
  const req = await one(db, `SELECT * FROM brand_requests WHERE id = $1`, [id]);
  if (!req) throw new AppError(404, 'not_found', 'No such request.');
  if (req.status !== 'pending') throw new AppError(409, 'decided', 'This request was already decided.');
  await db.query(`UPDATE brand_requests SET status = $2, note = $3 WHERE id = $1`, [id, decision, note ?? null]);
  if (decision === 'accepted') {
    const c = await one(db, `SELECT id FROM clusters WHERE lower(canonical_title) = lower($1)`, [req.product]);
    const clusterId = c?.id ?? (await one(db, `INSERT INTO clusters (canonical_title, norm_key, category) VALUES ($1, $2, $3) RETURNING id`, [req.product, normalizeTitle(req.product), req.category]))!.id;
    await db.query(`INSERT INTO episodes (cluster_id, title, sponsored, brand_request_id) VALUES ($1, $2, TRUE, $3)`, [clusterId, req.product, id]);
  }
  await dispatch(db, 'brand-request-pipeline', { requestId: id, event: decision });
  return one(db, `SELECT * FROM brand_requests WHERE id = $1`, [id]);
}

// ---- inbox / widget ----

export async function inbox(db: Db, user: User) {
  const items = await db.query(`SELECT * FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 30`, [user.id]);
  const badges = await db.query(`SELECT b.type, b.episode_id, e.title FROM badges b LEFT JOIN episodes e ON e.id = b.episode_id WHERE b.user_id = $1 ORDER BY b.created_at DESC`, [user.id]);
  const mine = await db.query(`SELECT s.id, s.title, s.status, s.pinned, s.cluster_id FROM suggestions s WHERE s.user_id = $1 ORDER BY s.id DESC LIMIT 20`, [user.id]);
  return { items, badges, suggestions: mine };
}

export async function markRead(db: Db, user: User) {
  await db.query(`UPDATE notifications SET read = TRUE WHERE user_id = $1`, [user.id]);
  return { ok: true };
}

/** W-02: tiny payload for a home-screen widget, priority order from PRD section 6.4. */
export async function widgetState(db: Db, user: User | null) {
  const r = await ranking(db, user, 3);
  const top = r.items.map((i: any) => i.title);
  const lines = ['What if I love it?!', 'Tell me what to taste next!', 'My tongue is ready.'];
  if (user) {
    const picked = await one(db, `SELECT text, link FROM notifications WHERE user_id = $1 AND kind = 'picked' AND NOT read ORDER BY id DESC LIMIT 1`, [user.id]);
    if (picked) return { status: 'Soo picked YOUR suggestion!', link: picked.link, top };
  }
  const card = await one(db, `SELECT e.id, e.title, v.cry_level FROM verdict_cards v JOIN episodes e ON e.id = v.episode_id WHERE v.published_at > now() - INTERVAL '3 days' ORDER BY v.published_at DESC LIMIT 1`);
  if (card) return { status: `New First Bite: ${card.title} · Cry level ${card.cry_level}`, link: `#/episode/${card.id}`, top };
  const hoursLeft = Math.round((new Date(r.week.closesAt).getTime() - Date.now()) / 3600_000);
  if (hoursLeft <= 3 && hoursLeft >= 0) return { status: `Voting closes in ${hoursLeft}h`, link: '#/', top };
  const open = await one(db, `SELECT e.id, (SELECT COUNT(*)::int FROM bite_ratings b WHERE b.episode_id = e.id) AS n FROM episodes e LEFT JOIN verdict_cards v ON v.episode_id = e.id WHERE v.episode_id IS NULL ORDER BY e.picked_at DESC LIMIT 1`);
  if (open) return { status: `${open.n} fans bit along. Your turn?`, link: `#/episode/${open.id}`, top };
  return { status: lines[new Date().getUTCHours() % lines.length], link: '#/', top };
}

// ---- demo ----

/** The public demo deployment sets DEMO_ROLLING_WEEK; only there may the data be reset. */
export const demoMode = () => process.env.DEMO_ROLLING_WEEK === 'true';

const DATA_TABLES = ['users', 'weeks', 'clusters', 'suggestions', 'votes', 'episodes', 'verdict_cards', 'bite_ratings', 'badges', 'brand_requests', 'payments', 'push_subscriptions', 'notifications', 'job_runs', 'demand_snapshots', 'settings'];
let resetting = false;

/**
 * Judges share one demo. Whoever publishes the verdict card first uses up the blind Bite Along for everyone else,
 * so the creator console can put the demo back: wipe every table, keep the one-time repair markers, seed again.
 */
export async function resetDemo(db: Db) {
  if (!demoMode()) throw new AppError(403, 'not_demo', 'Reset is only available on the demo deployment.');
  if (resetting) throw new AppError(409, 'busy', 'A reset is already running. Try again in a few seconds.');
  resetting = true;
  try {
    const markers = await db.query(`SELECT key, value FROM settings WHERE key LIKE 'repair:%'`);
    await db.query(`TRUNCATE ${DATA_TABLES.join(', ')} RESTART IDENTITY CASCADE`);
    for (const m of markers) await db.query(`INSERT INTO settings (key, value) VALUES ($1, $2::jsonb)`, [m.key, JSON.stringify(m.value)]);
    await seed(db);
  } finally {
    resetting = false;
  }
  return { ok: true };
}
