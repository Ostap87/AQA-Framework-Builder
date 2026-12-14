# Knex migrations

`migrateKnex(db)` (`../knex.ts`) applies the `.ts` files of this folder in the order of their names, each once; Knex
keeps the applied names in the `knex_migrations` table and locks `knex_migrations_lock` while it migrates.

A migration exports `up` and `down`, which get the Knex instance:

```ts
import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.schema.createTable('orders', (table) => {
    table.integer('id').primary();
  });
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTable('orders');
}
```

Name a new file with the time it was written first (`20260315120000_create_orders.ts`), so it runs after the existing
ones. Do not change a migration that already ran on a shared database: add a new one.

The migrations describe the schema the tests need. When the product's own migrations prepare the database, keep this
folder for test data only, or leave it empty.
