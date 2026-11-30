// Runs a job either on Render Workflows (production) or inline (local dev, tests).
// Render needs RENDER_API_KEY and WORKFLOW_SLUG (the workflow service's slug, set in render.yaml).
import type { Db } from '../db/db';
import { one } from '../db/db';
import { JOBS, type JobName } from './jobs';

export function workflowsEnabled(): boolean {
  if (process.env.VITEST) return false; // tests never start real Workflows runs
  return Boolean(process.env.RENDER_API_KEY && process.env.WORKFLOW_SLUG);
}

export async function dispatch(db: Db, task: JobName, ...args: unknown[]): Promise<{ id: number; mode: 'render' | 'inline'; result?: unknown }> {
  const mode = workflowsEnabled() ? 'render' : 'inline';
  const row = await one(db, `INSERT INTO job_runs (task, args, mode, status) VALUES ($1, $2, $3, 'queued') RETURNING id`, [task, JSON.stringify(args), mode]);
  const id = row!.id as number;
  if (mode === 'render') {
    try {
      const { Render } = await import('@renderinc/sdk');
      const render = new Render();
      const run = await render.workflows.startTask(`${process.env.WORKFLOW_SLUG}/${task}`, args as any[]);
      await db.query(`UPDATE job_runs SET status = 'started', run_id = $2 WHERE id = $1`, [id, (run as any).taskRunId ?? null]);
      return { id, mode };
    } catch (err) {
      // Fall back to inline so a Workflows outage never blocks the product.
      console.error(`[dispatch] Render Workflows start failed for ${task}, running inline`, err);
    }
  }
  try {
    const fn = JOBS[task] as (db: Db, ...a: any[]) => Promise<unknown>;
    const result = await fn(db, ...args);
    await db.query(`UPDATE job_runs SET status = 'succeeded', result = $2, finished_at = now(), mode = 'inline' WHERE id = $1`, [id, JSON.stringify(result ?? null)]);
    return { id, mode: 'inline', result };
  } catch (err) {
    await db.query(`UPDATE job_runs SET status = 'failed', result = $2, finished_at = now() WHERE id = $1`, [id, JSON.stringify({ error: String(err) })]);
    throw err;
  }
}
