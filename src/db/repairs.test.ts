import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDb, type Db } from './db';
import { runRepairs } from './repairs';
import { seed } from './seed';
import { workflowsEnabled } from '../jobs/dispatch';

let db: Db;
beforeAll(async () => {
  db = await openDb({ memory: true });
  await seed(db);
});
afterAll(async () => db.close());

const count = async (sql: string) => (await db.query(sql))[0].n as number;

describe('ops safety', () => {
  it('never starts real Workflows runs from tests', () => {
    expect(workflowsEnabled()).toBe(false);
  });

  it('removes only the leaked rows, and only once', async () => {
    const notesBefore = await count(`SELECT COUNT(*)::int AS n FROM notifications`);
    await db.query(`INSERT INTO notifications (user_id, kind, text, created_at) VALUES ('demo-fan-leo', 'card', 'leaked', '2026-11-30T03:46:10Z')`);
    await db.query(
      `INSERT INTO job_runs (task, args, mode, status, created_at) VALUES
        ('push-fanout', '[]', 'render-worker', 'failed', '2026-11-30T03:46:11Z'),
        ('push-fanout', '[]', 'inline', 'succeeded', '2026-11-30T03:46:11Z'),
        ('push-fanout', '[]', 'render-worker', 'succeeded', '2026-11-30T05:00:00Z')`,
    );
    await runRepairs(db);
    expect(await count(`SELECT COUNT(*)::int AS n FROM notifications`)).toBe(notesBefore);
    expect(await db.query(`SELECT mode, created_at FROM job_runs WHERE task = 'push-fanout' ORDER BY id`)).toHaveLength(2);

    // A later row in the same window is left alone because the repair is recorded as done.
    await db.query(`INSERT INTO notifications (user_id, kind, text, created_at) VALUES ('demo-fan-leo', 'card', 'later', '2026-11-30T03:46:30Z')`);
    await runRepairs(db);
    expect(await count(`SELECT COUNT(*)::int AS n FROM notifications`)).toBe(notesBefore + 1);
  });
});
