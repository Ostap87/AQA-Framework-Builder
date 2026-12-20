import { defineProject } from 'vitest/config';

// Plan 9i (integration, R-P643): the generator suites render whole projects from the catalogs; under a full
// parallel run they took longer than vitest's 5 s default and failed with timeouts that pass alone.
export default defineProject({
  test: {
    name: '@fb/generator',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
