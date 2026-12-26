// W5: one automatic retry of a failed combo. A combo that fails and then passes is FLAKY: not a pass and not a failure of
// the change, but a result of its own in the output, the summary and results.json, with the reason of the failure and
// its log (<combo>.attempt-1.log). A combo that fails twice FAILs, so a deterministic failure is never hidden. A combo that
// hung (a time limit stopped it) gets no retry: a green retry would hide the cause.
// HARNESS_RETRIES=0 turns the retry off. At most MAX_RETRIED_COMBOS combos of a run get one: when more fail, the change or
// the machine is broken, and retrying everything would only double the time until the run says so.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const MAX_RETRIED_COMBOS = 5;
export const RESULTS = ['PASS', 'FLAKY', 'FAIL', 'SKIP'];

/** Retries per failed combo from HARNESS_RETRIES: 1 (default) or 0. */
export function comboRetries(env = process.env) {
  const value = env.HARNESS_RETRIES?.trim();
  if (!value) return 1;
  if (value === '0' || value === '1') return Number(value);
  throw new Error(`HARNESS_RETRIES must be 0 or 1, got "${value}"`);
}

/**
 * The outcome of a combo during which commands ran into their time limit (`timeouts`): never a PASS, not even when the
 * combo expected the command to fail, and the note names the limit.
 */
export function withCommandTimeouts(outcome, timeouts) {
  if (timeouts.length === 0) return outcome;
  const note = [...timeouts, ...(outcome.note && !timeouts.some((t) => outcome.note.includes(t)) ? [outcome.note] : [])].join('; ');
  return { ...outcome, result: 'FAIL', note };
}

/** One row from the attempts of a combo (each with result, note and seconds). */
export function combineAttempts(attempts) {
  const last = attempts.at(-1);
  if (attempts.length === 1) return { ...last, attempts };
  const first = attempts[0];
  const seconds = attempts.reduce((sum, a) => sum + Number(a.seconds), 0).toFixed(1);
  if (last.result === 'PASS') {
    return { ...last, result: 'FLAKY', note: `failed, then passed on a retry; first attempt: ${first.note ?? 'no note'}`, seconds, attempts };
  }
  // A retry that could not run proves nothing.
  return { ...last, result: 'FAIL', note: `failed twice; first attempt: ${first.note ?? 'no note'}; retry: ${last.note ?? last.result}`, seconds, attempts };
}

/** Decides whether a failed combo gets a retry, `limit` times per run; one that hung never does. */
export function retryBudget(retries, limit = MAX_RETRIED_COMBOS) {
  let left = retries > 0 ? limit : 0;
  return {
    take(attempt) {
      if (attempt.result !== 'FAIL' || attempt.hung || left === 0) return false;
      left -= 1;
      return true;
    },
  };
}

/** The number of rows per result, zeros included. */
export function countResults(rows) {
  return Object.fromEntries(RESULTS.map((result) => [result, rows.filter((r) => r.result === result).length]));
}

/** The content of results.json. `complete` is false until the last combo has run (a cancelled job leaves it so). */
export function resultsDocument(rows, { planned, shard, complete }) {
  return {
    schemaVersion: 1,
    os: process.platform,
    shard: shard ? `${shard.index}/${shard.count}` : null,
    complete,
    planned,
    totals: countResults(rows),
    combos: rows.map(({ name, result, note, seconds, attempts }) => ({
      name, result, note: note ?? '', seconds: Number(seconds),
      attempts: attempts.map((a) => ({ result: a.result, note: a.note ?? '', seconds: Number(a.seconds), hung: a.hung === true })),
    })),
  };
}

export function writeResults(path, rows, options) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(resultsDocument(rows, options), null, 2)}\n`);
}

/** On GitHub: a warning on the run page for every FLAKY combo and a table of the FLAKY and FAILed ones in the summary. */
export function reportToGitHub(rows, env = process.env, log = console.log) {
  if (env.GITHUB_ACTIONS !== 'true') return;
  const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').slice(0, 500);
  const notable = rows.filter((r) => r.result === 'FLAKY' || r.result === 'FAIL');
  for (const r of notable.filter((r) => r.result === 'FLAKY')) {
    log(`::warning title=FLAKY ${r.name}::${oneLine(r.note).replaceAll('%', '%25')}`);
  }
  if (notable.length === 0 || !env.GITHUB_STEP_SUMMARY) return;
  const cell = (text) => oneLine(text).replaceAll('|', '\\|').replaceAll('<', '&lt;');
  appendFileSync(
    env.GITHUB_STEP_SUMMARY,
    `\n| Combo | Result | Note |\n|---|---|---|\n${notable.map((r) => `| ${r.name} | ${r.result} | ${cell(r.note)} |`).join('\n')}\n`,
  );
}
