import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import type { DatabaseSync } from 'node:sqlite';

const DB_PATH = path.resolve(process.cwd(), 'server', 'data', 'cinedistrict.db');
const SNAPSHOT_ID = 'primary';

let pool: Pool | null = null;
let syncTimer: NodeJS.Timeout | null = null;

function getPool(): Pool | null {
  const url = (process.env.DATABASE_URL || '').trim();
  if (!url) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: url,
      ssl: url.includes('localhost') || url.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

/**
 * Restores the latest SQLite database snapshot from PostgreSQL on startup (when DATABASE_URL is configured).
 */
export async function restoreDatabaseFromPostgres(): Promise<void> {
  const pg = getPool();
  if (!pg) return;

  try {
    await pg.query(`
      CREATE TABLE IF NOT EXISTS cinedistrict_snapshots (
        id TEXT PRIMARY KEY,
        data BYTEA NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const res = await pg.query<{ data: Buffer }>(
      'SELECT data FROM cinedistrict_snapshots WHERE id = $1',
      [SNAPSHOT_ID]
    );
    if (res.rows[0]?.data && res.rows[0].data.length > 0) {
      fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
      fs.writeFileSync(DB_PATH, res.rows[0].data);
      console.log('🐘 Restored CineDistrict database snapshot from PostgreSQL.');
    }
  } catch (err) {
    console.warn('⚠️ PostgreSQL restore skipped:', err instanceof Error ? err.message : err);
  }
}

/**
 * Flushes SQLite WAL and uploads an atomic snapshot to PostgreSQL.
 */
export async function backupDatabaseToPostgres(db: DatabaseSync): Promise<void> {
  const pg = getPool();
  if (!pg) return;

  try {
    db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    const data = fs.readFileSync(DB_PATH);
    await pg.query(
      `INSERT INTO cinedistrict_snapshots (id, data, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [SNAPSHOT_ID, data]
    );
  } catch (err) {
    console.warn('⚠️ PostgreSQL backup failed:', err instanceof Error ? err.message : err);
  }
}

export function startPostgresSyncScheduler(db: DatabaseSync) {
  const pg = getPool();
  if (!pg) return;

  // Periodic backup every 60s + graceful shutdown flush
  syncTimer = setInterval(() => {
    backupDatabaseToPostgres(db).catch(() => {});
  }, 60_000);

  const shutdown = async () => {
    if (syncTimer) clearInterval(syncTimer);
    await backupDatabaseToPostgres(db);
    await pg.end().catch(() => {});
    process.exit(0);
  };

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
