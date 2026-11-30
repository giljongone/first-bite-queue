// Render Workflows service (PRD section 9.2). Each task runs on its own Render instance and
// reuses the same job functions the web app runs inline during local development.
import { task, type TaskContext } from '@renderinc/sdk/workflows';
import { openDb, type Db } from '../db/db';
import { biteAlongReveal, brandRequestPipeline, clusterSuggestions, demandSnapshot, pushFanout, renderVerdictCard, tallyWeek, type Fanout } from '../jobs/jobs';

let dbPromise: Promise<Db> | null = null;
const db = () => (dbPromise ??= openDb());

async function logged<T>(name: string, args: unknown[], fn: () => Promise<T>): Promise<T> {
  const d = await db();
  const row = await d.query(`INSERT INTO job_runs (task, args, mode, status) VALUES ($1, $2, 'render-worker', 'running') RETURNING id`, [name, JSON.stringify(args)]);
  try {
    const result = await fn();
    await d.query(`UPDATE job_runs SET status = 'succeeded', result = $2, finished_at = now() WHERE id = $1`, [row[0].id, JSON.stringify(result ?? null)]);
    return result;
  } catch (err) {
    await d.query(`UPDATE job_runs SET status = 'failed', result = $2, finished_at = now() WHERE id = $1`, [row[0].id, JSON.stringify({ error: String(err) })]);
    throw err;
  }
}

task({ plan: 'starter', name: 'tally-week', retry: { maxRetries: 2, waitDurationMs: 2000 } }, async (_ctx: TaskContext) => logged('tally-week', [], async () => tallyWeek(await db())));
task({ plan: 'starter', name: 'cluster-suggestions' }, async (_ctx: TaskContext) => logged('cluster-suggestions', [], async () => clusterSuggestions(await db())));
task({ plan: 'starter', name: 'render-verdict-card' }, async (_ctx: TaskContext, episodeId: number) => logged('render-verdict-card', [episodeId], async () => renderVerdictCard(await db(), episodeId)));
task({ plan: 'starter', name: 'bite-along-reveal' }, async (_ctx: TaskContext, episodeId: number) => logged('bite-along-reveal', [episodeId], async () => biteAlongReveal(await db(), episodeId)));
task({ plan: 'starter', name: 'push-fanout', retry: { maxRetries: 3, waitDurationMs: 1000 } }, async (_ctx: TaskContext, msg: Fanout) => logged('push-fanout', [msg], async () => pushFanout(await db(), msg)));
task({ plan: 'starter', name: 'brand-request-pipeline', retry: { maxRetries: 2, waitDurationMs: 2000 } }, async (_ctx: TaskContext, input: { requestId: number; event: 'submitted' | 'accepted' | 'declined' }) =>
  logged('brand-request-pipeline', [input], async () => brandRequestPipeline(await db(), input)),
);
task({ plan: 'starter', name: 'demand-snapshot' }, async (_ctx: TaskContext) => logged('demand-snapshot', [], async () => demandSnapshot(await db())));
