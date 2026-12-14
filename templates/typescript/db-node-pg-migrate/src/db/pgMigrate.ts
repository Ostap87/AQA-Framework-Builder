import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';

const MIGRATIONS = fileURLToPath(new URL('./pg-migrations', import.meta.url));

/**
 * Applies the migrations of db/pg-migrations not applied yet to the PostgreSQL database of `url`, in the order of their
 * names; node-pg-migrate keeps the applied ones in pgmigrations and holds an advisory lock while it migrates, so
 * parallel workers wait. The CLI runs the same files with DATABASE_URL, see the README of pg-migrations (it passes the
 * same ignore pattern).
 */
export async function migratePostgres(url: string): Promise<void> {
  await runner({
    databaseUrl: url,
    dir: MIGRATIONS,
    direction: 'up',
    migrationsTable: 'pgmigrations',
    // Every file but the hidden ones and the README is a migration.
    ignorePattern: '\\..*|.*\\.md',
    log: () => undefined,
  });
}
