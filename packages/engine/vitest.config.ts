import { defineProject } from 'vitest/config';

// W5: the engine suites load and validate whole catalogs in the same parallel run as the CLI and the generator, which
// needed more than vitest's 5 s default there (plan 9i, R-P643); the limits are the same.
export default defineProject({
  test: {
    name: '@fb/engine',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
