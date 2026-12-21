import { defineProject } from 'vitest/config';

// Plan 9i (integration review I-4, R-P643): the CLI suites generate projects, spawn `node main.ts` and load catalogs.
// Under a full parallel run they took longer than vitest's 5 s default and failed with timeouts that pass alone.
export default defineProject({
  test: {
    name: '@fb/cli',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
