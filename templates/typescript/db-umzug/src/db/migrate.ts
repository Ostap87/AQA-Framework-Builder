import { fileURLToPath, pathToFileURL } from 'node:url';
import { Umzug } from 'umzug';
import type { MigrationParams, UmzugStorage } from 'umzug';
import { sql } from './sql.ts';
import type { SqlDatabase } from './sql.ts';

/** What a migration file of db/migrations exports. */
interface MigrationModule {
  up: (params: MigrationParams<SqlDatabase>) => Promise<void>;
  down: (params: MigrationParams<SqlDatabase>) => Promise<void>;
}

/** Keeps the names of the applied migrations in the umzug_migrations table, created on first use. */
export class SqlStorage implements UmzugStorage<SqlDatabase> {
  async logMigration({ name, context }: MigrationParams<SqlDatabase>): Promise<void> {
    await this.ensureTable(context);
    await context.query(sql`INSERT INTO umzug_migrations (name) VALUES (${name})`);
  }

  async unlogMigration({ name, context }: MigrationParams<SqlDatabase>): Promise<void> {
    await this.ensureTable(context);
    await context.query(sql`DELETE FROM umzug_migrations WHERE name = ${name}`);
  }

  async executed({ context }: Pick<MigrationParams<SqlDatabase>, 'context'>): Promise<string[]> {
    await this.ensureTable(context);
    const rows = await context.query<{ name: string }>(sql`SELECT name FROM umzug_migrations ORDER BY name`);
    return rows.map((row) => row.name);
  }

  /** Not every database has CREATE TABLE IF NOT EXISTS (SQL Server, Oracle), so the table is probed first. */
  private async ensureTable(database: SqlDatabase): Promise<void> {
    try {
      await database.query(sql`SELECT name FROM umzug_migrations WHERE 1 = 0`);
    } catch {
      await database.query(sql`CREATE TABLE umzug_migrations (name VARCHAR(255) PRIMARY KEY)`);
    }
  }
}

const MIGRATIONS = fileURLToPath(new URL('./migrations', import.meta.url));

/**
 * Applies the migrations of db/migrations not applied yet to `database`, in the order of their names. Umzug does not
 * lock: run it once before the tests (globalSetup or a beforeAll), not in every parallel worker.
 */
export async function migrate(database: SqlDatabase): Promise<void> {
  const umzug = new Umzug<SqlDatabase>({
    migrations: {
      // The .ts files only: the README of the folder is not a migration.
      glob: ['*.ts', { cwd: MIGRATIONS }],
      // Umzug's own resolver uses require(); import() of a file URL loads ES modules, also from C:\ paths.
      resolve: ({ name, path, context }) => {
        if (path === undefined) throw new Error(`The migration ${name} has no file`);
        const load = (): Promise<MigrationModule> => import(pathToFileURL(path).href) as Promise<MigrationModule>;
        return {
          name,
          up: async () => (await load()).up({ name, path, context }),
          down: async () => (await load()).down({ name, path, context }),
        };
      },
    },
    context: database,
    storage: new SqlStorage(),
    logger: undefined,
  });
  await umzug.up();
}
