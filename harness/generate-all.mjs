// Generates every harness combo with the CLI, as run-harness.mjs does (the selection without the harness-only `expect`
// block, `fb generate --selection <file> --out <dir>`), without building anything. Used for the Java byte-identity
// proof of plan 7a: generate with main and with the branch, then compare the trees with compare-trees.mjs.
//
// Usage: node harness/generate-all.mjs <outDir> [--cli <path to packages/cli/src/main.ts>] [--combos <dir>] [--jobs <n>]
//   <outDir>  every combo lands in <outDir>/<combo>/ (artifactId = combo name); the selections go to
//             <outDir>/_selections/<combo>.json. The directory must not exist or be empty.
//   --cli     the CLI entry point to run (default: this repository's); its repository root is the working directory,
//             so the CLI uses that repository's catalog and templates.
//   --combos  combo directory (default: harness/combos of this repository).
//   --jobs    parallel generations (default 6).
// Exit code 1 when any generation fails.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { readCombo } from './combo.mjs';

const HERE = import.meta.dirname;
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    cli: { type: 'string', default: join(HERE, '..', 'packages', 'cli', 'src', 'main.ts') },
    combos: { type: 'string', default: join(HERE, 'combos') },
    jobs: { type: 'string', default: '6' },
  },
});
if (positionals.length !== 1) {
  process.stderr.write('Usage: node harness/generate-all.mjs <outDir> [--cli <main.ts>] [--combos <dir>] [--jobs <n>]\n');
  process.exit(64);
}
const outDir = resolve(positionals[0]);
const cli = resolve(values.cli);
const cliRoot = join(dirname(cli), '..', '..', '..');
const jobs = Math.max(1, Number.parseInt(values.jobs, 10) || 1);
if (existsSync(outDir) && readdirSync(outDir).length > 0) {
  process.stderr.write(`${outDir} exists and is not empty.\n`);
  process.exit(1);
}
const selectionsDir = join(outDir, '_selections');
mkdirSync(selectionsDir, { recursive: true });

const names = readdirSync(values.combos)
  .filter((n) => n.endsWith('.json'))
  .map((n) => n.slice(0, -'.json'.length))
  .sort();

function generateOne(name) {
  const { selection } = readCombo(join(values.combos, `${name}.json`));
  const selectionPath = join(selectionsDir, `${name}.json`);
  writeFileSync(selectionPath, `${JSON.stringify(selection, null, 2)}\n`);
  return new Promise((done) => {
    const child = spawn(process.execPath, [cli, 'generate', '--selection', selectionPath, '--out', outDir], { cwd: cliRoot });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('close', (code) => done({ name, code, output }));
  });
}

const failed = [];
let next = 0;
async function worker() {
  while (next < names.length) {
    const name = names[next++];
    const r = await generateOne(name);
    if (r.code !== 0) failed.push(r);
  }
}
await Promise.all(Array.from({ length: Math.min(jobs, names.length) }, worker));

for (const f of failed) process.stderr.write(`FAIL ${f.name} (exit ${f.code})\n${f.output}\n`);
process.stdout.write(`Generated ${names.length - failed.length} of ${names.length} combos into ${outDir} with ${cli}\n`);
process.exit(failed.length === 0 ? 0 : 1);
