// F-09 Web Push. VAPID keys are generated once and stored in the settings table,
// so no secret has to be copied into the environment.
import * as webpush from 'web-push';
import type { Db } from '../db/db';
import { one } from '../db/db';

type Keys = { publicKey: string; privateKey: string };
let cached: Keys | null = null;

export async function vapidKeys(db: Db): Promise<Keys> {
  if (cached) return cached;
  const row = await one(db, `SELECT value FROM settings WHERE key = 'vapid'`);
  if (row) return (cached = row.value as Keys);
  const keys = webpush.generateVAPIDKeys();
  await db.query(`INSERT INTO settings (key, value) VALUES ('vapid', $1) ON CONFLICT (key) DO NOTHING`, [JSON.stringify(keys)]);
  const again = await one(db, `SELECT value FROM settings WHERE key = 'vapid'`);
  return (cached = again!.value as Keys);
}

export async function sendWebPush(db: Db, sub: { endpoint: string; keys: any }, payload: { title: string; body: string; url: string }): Promise<'sent' | 'gone' | 'failed'> {
  try {
    const keys = await vapidKeys(db);
    webpush.setVapidDetails('mailto:demo@first-bite-queue.invalid', keys.publicKey, keys.privateKey);
    await webpush.sendNotification({ endpoint: sub.endpoint, keys: typeof sub.keys === 'string' ? JSON.parse(sub.keys) : sub.keys }, JSON.stringify(payload), { TTL: 3600 });
    return 'sent';
  } catch (err: any) {
    if (err?.statusCode === 404 || err?.statusCode === 410) return 'gone';
    console.error('[push] failed', err?.statusCode ?? err);
    return 'failed';
  }
}
