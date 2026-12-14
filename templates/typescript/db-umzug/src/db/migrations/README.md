# Migrations (Umzug)

`migrate(database)` (`../migrate.ts`) applies the `.ts` files of this folder in the order of their names, each once,
through the sql tag layer (`../sql.ts`); Umzug keeps the applied names in the `umzug_migrations` table.

A migration exports `up` and `down`, which get the database as `context`:

```ts
import { sql } from '../sql.ts';
import type { MigrationParams } from 'umzug';
import type { SqlDatabase } from '../sql.ts';

export async function up({ context: database }: MigrationParams<SqlDatabase>): Promise<void> {
  await database.query(sql`CREATE TABLE orders (id INT PRIMARY KEY)`);
}

export async function down({ context: database }: MigrationParams<SqlDatabase>): Promise<void> {
  await database.query(sql`DROP TABLE orders`);
}
```

Name a new file with the time it was written first (`2026.03.15T12.00.00.create-orders.ts`), so it runs after the
existing ones. Do not change a migration that already ran on a shared database: add a new one. Umzug does not lock the
database: run `migrate` once before the tests, not in every parallel worker.

The migrations describe the schema the tests need. When the product's own migrations prepare the database, keep this
folder for test data only, or leave it empty.
