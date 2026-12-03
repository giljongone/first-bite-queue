import { Hono, type Context } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Db } from '../db/db';
import { one } from '../db/db';
import * as svc from './services';
import { AppError, type User } from './services';
import { vapidKeys } from './push';
import { dispatch, workflowsEnabled } from '../jobs/dispatch';
import { JOBS, type JobName } from '../jobs/jobs';
import { RateLimiter, WRITE_LIMITS } from './ratelimit';

const COOKIE = 'fbq_uid';

export function createApp(db: Db, limiter = new RateLimiter()) {
  const app = new Hono();

  const viewer = async (c: Context) => svc.getUser(db, getCookie(c, COOKIE));
  const need = async (c: Context, ...roles: User['role'][]) => {
    const u = await viewer(c);
    if (!u) throw new AppError(401, 'login', 'Pick a demo account to continue.');
    if (roles.length && !roles.includes(u.role) && u.role !== 'admin') throw new AppError(403, 'role', `This needs a ${roles.join(' or ')} account.`);
    return u;
  };
  const body = async (c: Context) => (await c.req.json().catch(() => ({}))) as any;

  app.onError((err, c) => {
    if (err instanceof AppError) return c.json({ error: err.code, message: err.message }, err.status as any);
    console.error('[api] unexpected error', err);
    return c.json({ error: 'server', message: 'Something went wrong on our side.' }, 500);
  });

  // Abuse guard on writes: per signed-in user, else per client IP.
  app.use('/api/*', async (c, next) => {
    if (c.req.method === 'GET') return next();
    const p = c.req.path;
    const bucket = /\/vote$/.test(p) ? 'vote' : p === '/api/suggestions' ? 'suggest' : /\/bite$/.test(p) ? 'bite' : p === '/api/login' ? 'login' : 'other';
    const who = getCookie(c, COOKIE) || (c.req.header('x-forwarded-for') ?? '').split(',')[0].trim() || 'anon';
    const wait = limiter.take(`rl:${bucket}:${who}`, WRITE_LIMITS[bucket]);
    if (wait > 0) {
      c.header('retry-after', String(wait));
      return c.json({ error: 'rate_limited', message: `Slow down a little — try again in ${wait}s.` }, 429);
    }
    return next();
  });

  app.get('/healthz', async (c) => {
    const t = Date.now();
    await db.query('SELECT 1');
    return c.json({ ok: true, db: db.kind, dbMs: Date.now() - t, workflows: workflowsEnabled() ? 'render' : 'inline' });
  });

  // ---- demo auth (F-02 is replaced by a role picker for judging; see README) ----
  app.get('/api/demo-accounts', async (c) => c.json(await db.query(`SELECT id, display_name, role, is_member FROM users WHERE id LIKE 'demo-%' ORDER BY id`)));
  app.post('/api/login', async (c) => {
    const { id } = await body(c);
    const u = await svc.getUser(db, id);
    if (!u || !String(id).startsWith('demo-')) throw new AppError(400, 'bad_account', 'Unknown demo account.');
    setCookie(c, COOKIE, u.id, { path: '/', httpOnly: true, sameSite: 'Lax', maxAge: 60 * 60 * 24 * 30 });
    return c.json(u);
  });
  app.post('/api/logout', (c) => {
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });
  app.get('/api/me', async (c) => c.json(await viewer(c)));

  // ---- fans ----
  app.get('/api/ranking', async (c) => c.json(await svc.ranking(db, await viewer(c))));
  app.get('/api/similar', async (c) => c.json(await svc.similarSuggestions(db, c.req.query('title') ?? '')));
  app.post('/api/suggestions', async (c) => c.json(await svc.suggest(db, await need(c, 'fan'), await body(c))));
  app.post('/api/clusters/:id/vote', async (c) => c.json(await svc.vote(db, await need(c, 'fan'), Number(c.req.param('id')))));
  app.delete('/api/clusters/:id/vote', async (c) => c.json(await svc.unvote(db, await need(c, 'fan'), Number(c.req.param('id')))));
  app.post('/api/clusters/:id/report', async (c) => c.json(await svc.report(db, await need(c), Number(c.req.param('id')))));
  app.post('/api/clusters/:id/pin', async (c) => c.json(await svc.pinSuggestion(db, await need(c, 'fan'), Number(c.req.param('id')))));
  app.get('/api/episodes', async (c) => c.json(await svc.episodes(db, await viewer(c))));
  app.get('/api/episodes/:id', async (c) => c.json(await svc.episodeDetail(db, await viewer(c), Number(c.req.param('id')))));
  app.post('/api/episodes/:id/bite', async (c) => c.json(await svc.biteAlong(db, await need(c, 'fan'), Number(c.req.param('id')), await body(c))));
  app.get('/api/episodes/:id/card.svg', async (c) => {
    const row = await one(db, `SELECT share_svg FROM verdict_cards WHERE episode_id = $1`, [Number(c.req.param('id'))]);
    if (!row?.share_svg) return c.text('Not published yet', 404);
    return c.body(row.share_svg, 200, { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=300' });
  });
  app.post('/api/club/join', async (c) => c.json(await svc.joinClub(db, await need(c, 'fan'))));
  app.post('/api/club/leave', async (c) => c.json(await svc.leaveClub(db, await need(c, 'fan'))));
  app.get('/api/inbox', async (c) => c.json(await svc.inbox(db, await need(c))));
  app.post('/api/inbox/read', async (c) => c.json(await svc.markRead(db, await need(c))));
  app.get('/api/widget/state', async (c) => {
    c.header('cache-control', 'private, max-age=60');
    return c.json(await svc.widgetState(db, await viewer(c)));
  });

  // ---- push ----
  app.get('/api/push/key', async (c) => c.json({ publicKey: (await vapidKeys(db)).publicKey }));
  app.post('/api/push/subscribe', async (c) => {
    const u = await need(c);
    const sub = await body(c);
    if (!sub?.endpoint || !sub?.keys) throw new AppError(400, 'bad_subscription', 'Invalid push subscription.');
    await db.query(`INSERT INTO push_subscriptions (endpoint, user_id, keys) VALUES ($1, $2, $3) ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, keys = EXCLUDED.keys`, [sub.endpoint, u.id, JSON.stringify(sub.keys)]);
    return c.json({ ok: true });
  });

  // ---- brands ----
  app.get('/api/brands/demand', async (c) => c.json(await svc.demandBoard(db)));
  app.post('/api/brands/requests', async (c) => c.json(await svc.brandRequest(db, await need(c, 'brand'), await body(c))));
  app.get('/api/brands/requests', async (c) => c.json(await svc.brandRequests(db, await need(c, 'brand', 'creator'))));

  // ---- creator console ----
  app.get('/api/creator/queue', async (c) => {
    await need(c, 'creator');
    return c.json(await svc.creatorQueue(db));
  });
  app.post('/api/creator/pick/:clusterId', async (c) => c.json(await svc.pick(db, await need(c, 'creator'), Number(c.req.param('clusterId')))));
  app.post('/api/creator/episodes/:id/verdict', async (c) => c.json(await svc.publishVerdict(db, await need(c, 'creator'), Number(c.req.param('id')), await body(c))));
  app.post('/api/creator/requests/:id/:decision', async (c) => {
    const d = c.req.param('decision');
    if (d !== 'accepted' && d !== 'declined') throw new AppError(400, 'bad_decision', 'accept or decline');
    return c.json(await svc.decideBrandRequest(db, await need(c, 'creator'), Number(c.req.param('id')), d, (await body(c)).note));
  });
  app.get('/api/creator/dashboard', async (c) => {
    await need(c, 'creator');
    return c.json(await svc.dashboard(db));
  });
  app.post('/api/creator/reset-demo', async (c) => {
    await need(c, 'creator');
    return c.json(await svc.resetDemo(db));
  });
  app.post('/api/creator/jobs/:task', async (c) => {
    await need(c, 'creator');
    const task = c.req.param('task') as JobName;
    if (!(task in JOBS)) throw new AppError(404, 'no_task', 'Unknown job.');
    const args = (await body(c)).args ?? [];
    return c.json(await dispatch(db, task, ...args));
  });

  return app;
}
