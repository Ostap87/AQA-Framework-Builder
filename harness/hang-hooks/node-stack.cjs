'use strict';
// W5: Node.js loads this file at start through NODE_OPTIONS (harness/hang-evidence.mjs). Shortly before the time limit of
// the harness command it writes what the process is doing and what keeps it alive: the JavaScript stack and the active
// handles (sockets, timers, child processes). Only these parts of the diagnostic report are written, never the environment
// variables or the command line. The timer is unref'd, so a program that ends earlier is not kept waiting.
// While the main thread is blocked by a synchronous call no timer runs, and no file appears.
try {
  const at = Number(process.env.HARNESS_STACKS_AT);
  const dir = process.env.HARNESS_STACKS_DIR;
  const wait = at - Date.now();
  if (dir && wait > 0 && require('node:worker_threads').isMainThread) {
    const { writeFileSync } = require('node:fs');
    const { join } = require('node:path');
    setTimeout(() => {
      try {
        // No reverse DNS lookups of the peers.
        process.report.excludeNetwork = true;
        const report = process.report.getReport();
        const stack = (r) => [r.javascriptStack?.message, ...(r.javascriptStack?.stack ?? [])].filter(Boolean).join('\n  ');
        const lines = [
          `JavaScript stack: ${stack(report)}`,
          ...(report.workers ?? []).map((worker, i) => `JavaScript stack of worker ${i + 1}: ${stack(worker)}`),
          `active resources: ${process.getActiveResourcesInfo?.().join(', ')}`,
          'libuv handles:',
          ...(report.libuv ?? []).map(({ address, ...handle }) => `  ${JSON.stringify(handle)}`),
          'end of report',
        ];
        writeFileSync(join(dir, `node-${process.pid}.txt`), `${lines.join('\n')}\n`);
      } catch {
        // Evidence only: it must never change a run.
      }
    }, wait).unref();
  }
} catch {
  // As above.
}
