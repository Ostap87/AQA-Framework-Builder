# Kysely migrations

`migrateKysely(db)` (`../kysely.ts`) applies the `.ts` files of this folder in the order of their names, each once;
Kysely keeps the applied names in the `kysely_migration` table and locks `kysely_migration_lock` while it migrates.

A migration exports `up` and `down`, which get the Kysely instance. It sees the database as `Kysely<unknown>`, because
it must keep working when the tables change later:

```ts
import type { Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('orders')
    .addColumn('id', 'integer', (column) => column.primaryKey())
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('orders').execute();
}
```

Name a new file so it sorts after the existing ones (`2026_03_15_create_orders.ts`) and add its table to the
`Database` interface the queries use. Do not change a migration that already ran on a shared database: add a new one.

The migrations describe the schema the tests need. When the product's own migrations prepare the database, keep this
folder for test data only, or leave it empty.
