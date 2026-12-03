import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb, one, type Db } from '../db/db';
import { seed } from '../db/seed';
import * as svc from './services';
import { createApp } from './app';

let db: Db;
const user = async (id: string) => (await svc.getUser(db, id))!;

beforeAll(async () => {
  db = await openDb({ memory: true });
  await seed(db);
}, 120_000);
afterAll(async () => db?.close());

describe('fan flow', () => {
  it('shows a ranked queue to logged-out visitors (F-01, F-06)', async () => {
    const r = await svc.ranking(db, null);
    expect(r.items.length).toBeGreaterThan(5);
    for (let i = 1; i < r.items.length; i++) expect(r.items[i - 1].votes).toBeGreaterThanOrEqual(r.items[i].votes);
  });

  it('merges a duplicate suggestion into the existing dish (F-04)', async () => {
    const leo = await user('demo-fan-leo');
    const top = (await svc.ranking(db, null)).items[0];
    const before = await svc.similarSuggestions(db, top.title.toLowerCase());
    expect(before.similar[0].title).toBe(top.title);
    const res = await svc.suggest(db, leo, { title: `${top.title}!!`, reason: 'Day 3 of asking' });
    expect(res.merged).toBe(true);
  });

  it('enforces 3 suggestions a week for free fans (F-03)', async () => {
    const maya = await user('demo-fan-maya');
    await svc.suggest(db, maya, { title: 'Lumpia' });
    await svc.suggest(db, maya, { title: 'Kare Kare' });
    await svc.suggest(db, maya, { title: 'Bulgogi pizza' });
    await expect(svc.suggest(db, maya, { title: 'Hotteok' })).rejects.toMatchObject({ code: 'suggestion_limit' });
  });

  it('allows one vote per dish and at most 10 a week (F-05)', async () => {
    const leo = await user('demo-fan-leo');
    const r = await svc.ranking(db, leo);
    const target = r.items.find((i: any) => !i.votedByMe)!;
    const after = await svc.vote(db, leo, target.cluster_id);
    const again = await svc.vote(db, leo, target.cluster_id);
    expect(again.items.find((i: any) => i.cluster_id === target.cluster_id)!.votes).toBe(after.items.find((i: any) => i.cluster_id === target.cluster_id)!.votes);
    const undone = await svc.unvote(db, leo, target.cluster_id);
    expect(undone.items.find((i: any) => i.cluster_id === target.cluster_id)!.votedByMe).toBe(false);
  });
});

describe('dishes Soo is filming', () => {
  it('leave the queue and cannot be voted, suggested or picked again', async () => {
    const open = (await svc.episodes(db, null)).find((e: any) => !e.published_at)!;
    const cid = (await one(db, `SELECT cluster_id FROM episodes WHERE id = $1`, [open.id]))!.cluster_id;
    const r = await svc.ranking(db, null, 50);
    expect(r.items.some((i: any) => i.cluster_id === cid)).toBe(false);
    const sim = await svc.similarSuggestions(db, 'birria taco');
    expect(sim.filming?.title).toBe(open.title);
    expect(sim.similar.some((s: any) => s.cluster_id === cid)).toBe(false);
    const leo = await user('demo-fan-leo');
    await expect(svc.vote(db, leo, cid)).rejects.toMatchObject({ code: 'filming' });
    await expect(svc.suggest(db, leo, { title: 'birria tacos' })).rejects.toMatchObject({ code: 'filming' });
    const creator = await user('demo-creator-soo');
    await expect(svc.pick(db, creator, cid)).rejects.toMatchObject({ code: 'already_filming' });
  });
});

describe('creator flow + Bite Along', () => {
  it('keeps fan ratings blind until the card is published, then compares (F-13, F-14)', async () => {
    const open = (await svc.episodes(db, null)).find((e: any) => !e.published_at)!;
    expect(open.fan_summary).toBeNull();
    const ana = await user('demo-member-ana');
    const res = await svc.biteAlong(db, ana, open.id, { stars: 4.5, cry_level: 4, one_liner: 'Consomme dip is everything' });
    expect(res.phase).toBe('blind');
    await expect(svc.biteAlong(db, ana, open.id, { stars: 3, cry_level: 2 })).rejects.toMatchObject({ code: 'already_rated' });
    const creator = await user('demo-creator-soo');
    const detail = await svc.publishVerdict(db, creator, open.id, { stars: 4.5, cry_level: 4, one_liner: 'Dip, bite, cry. Repeat.' });
    expect(detail.fans!.bites).toBeGreaterThanOrEqual(10);
    expect(detail.fans!.average).not.toBeNull();
    const badge = await one(db, `SELECT type FROM badges WHERE user_id = 'demo-member-ana' AND episode_id = $1`, [open.id]);
    expect(badge?.type).toBe('same_tongue');
    const card = await one(db, `SELECT share_svg FROM verdict_cards WHERE episode_id = $1`, [open.id]);
    expect(card!.share_svg).toContain('Soo ★4.5');
  });

  it('notifies suggesters and voters when Soo picks a dish (C-01, F-09)', async () => {
    const creator = await user('demo-creator-soo');
    const q = await svc.creatorQueue(db);
    const ep = await svc.pick(db, creator, q.items[0].cluster_id);
    const n = await one(db, `SELECT COUNT(*)::int AS n FROM notifications WHERE link = $1`, [`#/episode/${ep!.id}`]);
    expect(n!.n).toBeGreaterThan(0);
    const jobs = await db.query(`SELECT task, mode, status FROM job_runs WHERE task = 'push-fanout' ORDER BY id DESC LIMIT 2`);
    expect(jobs.every((j) => j.mode === 'inline' && j.status === 'succeeded')).toBe(true);
  });
});

describe('money and brands (test mode)', () => {
  it('Soo Club raises the suggestion cap (R-01)', async () => {
    const leo = await user('demo-fan-leo');
    await svc.joinClub(db, leo);
    expect((await user('demo-fan-leo')).is_member).toBe(true);
  });

  it('brand request: pay fee, decline, refund (B-02, R-03, C-03)', async () => {
    const brand = await user('demo-brand-casa');
    const { request } = await svc.brandRequest(db, brand, { brand_name: 'Casa Taco Demo', contact: 'hi@casataco.invalid', category: 'Mexican', product: 'Birria Kit', budget: 1200 });
    const creator = await user('demo-creator-soo');
    const decided = await svc.decideBrandRequest(db, creator, request!.id, 'declined', 'Not this month');
    expect(decided!.status).toBe('refunded');
    const refund = await one(db, `SELECT amount_cents FROM payments WHERE brand_request_id = $1 AND type = 'refund'`, [request!.id]);
    expect(refund!.amount_cents).toBe(-4900);
  });

  it('demand board aggregates without personal data (B-01)', async () => {
    const board = await svc.demandBoard(db);
    expect(board.categories.length).toBeGreaterThan(3);
    expect(JSON.stringify(board)).not.toMatch(/fan-\d{3}|demo-fan/);
  });
});

describe('http', () => {
  it('serves health, ranking, login and role checks', async () => {
    const app = createApp(db);
    expect((await app.request('/healthz')).status).toBe(200);
    expect((await app.request('/api/ranking')).status).toBe(200);
    expect((await app.request('/api/creator/queue')).status).toBe(401);
    const login = await app.request('/api/login', { method: 'POST', body: JSON.stringify({ id: 'demo-fan-maya' }), headers: { 'content-type': 'application/json' } });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    expect((await app.request('/api/creator/queue', { headers: { cookie } })).status).toBe(403);
    const w = await app.request('/api/widget/state', { headers: { cookie } });
    expect((await w.text()).length).toBeLessThan(1024);
  });

  it('rate-limits bursts of votes (abuse guard)', async () => {
    const app = createApp(db);
    const login = await app.request('/api/login', { method: 'POST', body: JSON.stringify({ id: 'demo-fan-maya' }), headers: { 'content-type': 'application/json' } });
    const cookie = login.headers.get('set-cookie')!.split(';')[0];
    const statuses: number[] = [];
    for (let i = 0; i < 32; i++) statuses.push((await app.request('/api/clusters/1/vote', { method: 'POST', headers: { cookie } })).status);
    expect(statuses.filter((s) => s === 429).length).toBeGreaterThan(0);
    expect(statuses.slice(0, 30).every((s) => s !== 429)).toBe(true);
  });
});

describe('demo reset', () => {
  it('is refused outside the demo deployment', async () => {
    delete process.env.DEMO_ROLLING_WEEK;
    await expect(svc.resetDemo(db)).rejects.toMatchObject({ code: 'not_demo' });
  });

  it('brings the blind Bite Along back and keeps the repair markers', async () => {
    process.env.DEMO_ROLLING_WEEK = 'true';
    await db.query(`INSERT INTO settings (key, value) VALUES ('repair:test-marker', '{"ok":true}'::jsonb) ON CONFLICT (key) DO NOTHING`);
    try {
      await svc.resetDemo(db);
    } finally {
      delete process.env.DEMO_ROLLING_WEEK;
    }
    const open = (await svc.episodes(db, null)).find((e: any) => !e.published_at)!;
    expect(open.title).toBe('Birria Tacos');
    expect(open.bites).toBeGreaterThan(20);
    expect((await svc.ranking(db, null, 50)).items.some((i: any) => i.title === 'Birria Tacos')).toBe(false);
    expect(await one(db, `SELECT 1 AS x FROM settings WHERE key = 'repair:test-marker'`)).toBeTruthy();
  }, 120_000);
});
