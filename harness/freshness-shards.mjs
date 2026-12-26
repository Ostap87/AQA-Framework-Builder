// W5: the combos and shards of the weekly catalog check (.github/workflows/catalog-freshness.yml). Every combo ran in one
// job of 240 minutes; on 2026-12-21 the harness took 233 of them. The combos now run in up to three shards, as in ci.yml.
//
// Which combos (plan 7i2, plan 9i): every combo after a Java bump; otherwise the ts-* combos after a TypeScript bump and
// the py-* combos after a Python bump, and the cs-* combos after a C# bump (plan 10i). The workflow proves the other languages unchanged by comparing generated files.
//
// Usage: node harness/freshness-shards.mjs   with JAVA, TYPESCRIPT, PYTHON and CSHARP ("true": versions of that catalog changed);
//   writes combos (separated by spaces; empty: every combo, as HARNESS_COMBOS) and matrix to GITHUB_OUTPUT.
import { appendFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { COMBOS_PER_SHARD, MAX_SHARDS } from './plan-combos.mjs';

/** The combos to run (none: every combo) and the matrix of the harness job, for the catalogs whose versions changed. */
export function freshnessShards({ java, typescript, python, csharp }, names) {
  if (!java && !typescript && !python && !csharp) throw new Error('no catalog versions changed: there is no harness to run');
  const prefixes = [...(typescript ? ['ts-'] : []), ...(python ? ['py-'] : []), ...(csharp ? ['cs-'] : [])];
  const selected = java ? names : names.filter((name) => prefixes.some((prefix) => name.startsWith(prefix)));
  if (selected.length === 0) throw new Error('no combo to run: harness/combos has none for the changed catalogs');
  const shards = Math.min(MAX_SHARDS, Math.ceil(selected.length / COMBOS_PER_SHARD));
  return {
    combos: java ? [] : selected,
    matrix: { include: Array.from({ length: shards }, (_, i) => ({ shard: `${i + 1}/${shards}`, 'shard-id': `${i + 1}-of-${shards}` })) },
  };
}

if (import.meta.main) {
  const names = readdirSync(join(import.meta.dirname, 'combos'))
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .sort();
  const changed = {
    java: process.env.JAVA === 'true',
    typescript: process.env.TYPESCRIPT === 'true',
    python: process.env.PYTHON === 'true',
    csharp: process.env.CSHARP === 'true',
  };
  const { combos, matrix } = freshnessShards(changed, names);
  const output = `combos=${combos.join(' ')}\nmatrix=${JSON.stringify(matrix)}\n`;
  console.log(output);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
}
