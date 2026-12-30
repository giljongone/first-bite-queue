import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Row = Record<string, any>;
export type Db = {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
  kind: 'postgres' | 'pglite';
};

const schemaPath = fileURLToPath(new URL('./schema.sql', import.meta.url));

async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 10_000, ssl: url.includes('localhost') ? undefined : { rejectUnauthorized: false } });
  return {
    kind: 'postgres',
    async query(sql, params = []) { return (await pool.query(sql, params as any[])).rows; },
    async close() { await pool.end(); },
  };
}

async function openPglite(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dirname(dir), { recursive: true });
  const pg = dir ? new PGlite(dir) : new PGlite();
  await pg.waitReady;
  return {
    kind: 'pglite',
    async query(sql, params = []) { return (await pg.query(sql, params as any[])).rows as any[]; },
    async close() { await pg.close(); },
  };
}

/** DATABASE_URL -> Render Postgres; otherwise an embedded Postgres (PGlite) for local dev and tests. */
export async function openDb(opts: { url?: string; dir?: string; memory?: boolean } = {}): Promise<Db> {
  // In-memory databases are for tests and must never pick up a real DATABASE_URL (Render sets it at build time).
  const url = opts.memory ? undefined : (opts.url ?? process.env.DATABASE_URL);
  if (url) {
    let pg: Db | undefined;
    try {
      pg = await openPostgres(url);
      await migrate(pg);
      return pg;
    } catch (err) {
      // The free Render database expires after its trial. Keep the demo up on the embedded database (sample data).
      console.warn('Postgres unavailable, using embedded database:', err instanceof Error ? err.message : err);
      await pg?.close().catch(() => {});
    }
  }
  const db = await openPglite(opts.memory ? undefined : (opts.dir ?? process.env.PGLITE_DIR ?? '.data/pglite'));
  await migrate(db);
  return db;
}

export async function migrate(db: Db) {
  const sql = readFileSync(schemaPath, 'utf8');
  for (const stmt of sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) await db.query(stmt);
}

export async function one<T extends Row = Row>(db: Db, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await db.query<T>(sql, params))[0];
}
