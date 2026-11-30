import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { openDb, one, type Db } from '../db/db';
import { seed } from '../db/seed';
import { currentWeek } from './services';

let db: Db;
beforeAll(async () => {
  db = await openDb({ memory: true });
  await seed(db);
});
afterAll(async () => db.close());
afterEach(() => {
  delete process.env.DEMO_ROLLING_WEEK;
});

const expire = async (id: number) => db.query(`UPDATE weeks SET closes_at = now() - interval '1 minute' WHERE id = $1`, [id]);

describe('weekly deadline (no cron needed)', () => {
  it('demo mode keeps the queue and moves the deadline forward', async () => {
    process.env.DEMO_ROLLING_WEEK = 'true';
    const before = await currentWeek(db);
    await expire(before.id);
    const after = await currentWeek(db);
    expect(after.id).toBe(before.id);
    expect(new Date(after.closes_at).getTime()).toBeGreaterThan(Date.now());
    expect(await one(db, `SELECT 1 FROM settings WHERE key = $1`, [`week:${before.id}:final`])).toBeTruthy();
  });

  it('normal mode closes the expired week and opens the next one', async () => {
    const before = await currentWeek(db);
    await expire(before.id);
    const after = await currentWeek(db);
    expect(after.id).not.toBe(before.id);
    expect((await one(db, `SELECT status FROM weeks WHERE id = $1`, [before.id]))!.status).toBe('closed');
  });
});
