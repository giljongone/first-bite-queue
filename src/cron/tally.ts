// Render cron job (4 times a day). Workflows have no built-in schedule yet, so this script starts the
// periodic tasks: weekly tally when voting has closed, duplicate review, demand snapshot, and the
// Bite Along refresh for cards published in the last 7 days.
import { openDb } from '../db/db';
import { dispatch } from '../jobs/dispatch';

const db = await openDb();
const started: string[] = [];
const open = await db.query(`SELECT id, closes_at FROM weeks WHERE status = 'open' ORDER BY id DESC LIMIT 1`);
if (!open.length || new Date(open[0].closes_at).getTime() <= Date.now()) {
  await dispatch(db, 'tally-week');
  started.push('tally-week');
}
await dispatch(db, 'cluster-suggestions');
started.push('cluster-suggestions');
if (new Date().getUTCHours() < 6) {
  await dispatch(db, 'demand-snapshot');
  started.push('demand-snapshot');
}
const recent = await db.query(`SELECT episode_id FROM verdict_cards WHERE published_at > now() - INTERVAL '7 days'`);
for (const r of recent) {
  await dispatch(db, 'bite-along-reveal', r.episode_id);
  started.push(`bite-along-reveal:${r.episode_id}`);
}
console.log(`[cron] started ${started.join(', ')}`);
await db.close();
