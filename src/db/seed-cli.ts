import { openDb } from './db';
import { seedIfEmpty } from './seed';

const db = await openDb();
const seeded = await seedIfEmpty(db);
console.log(seeded ? 'Seeded demo data.' : 'Database already has data; nothing to do.');
await db.close();
