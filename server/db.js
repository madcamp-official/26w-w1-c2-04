import { openPostgres } from './postgres.js';
export { unpack } from './postgres.js';
export async function openDb({ databaseUrl = process.env.DATABASE_URL, dbFile, schema } = {}) {
  if (databaseUrl) return openPostgres(databaseUrl, { schema });
  if (!dbFile) throw new Error('DATABASE_URL required; SQLite rollback requires explicit DB_FILE');
  const { openDb: openSqlite } = await import('./sqlite.js');
  return openSqlite(dbFile);
}
