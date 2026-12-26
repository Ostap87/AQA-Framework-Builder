import { defineConfig } from 'vitest/config';

// As in the CLI, the generator and the engine (their vitest.config.ts): all projects share the same busy machine. For
// app-dom it is also more than the 10 seconds `waitFor` may take (test/setup-dom.ts).
const limits = { testTimeout: 30_000, hookTimeout: 30_000 };

export default defineConfig({
  test: {
    projects: [
      'packages/!(app)',
      {
        extends: './packages/app/vite.config.ts',
        test: { name: 'app', root: 'packages/app', include: ['test/**/*.test.ts'], environment: 'node', ...limits },
      },
      {
        extends: './packages/app/vite.config.ts',
        test: {
          name: 'app-dom',
          root: 'packages/app',
          include: ['test/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['test/setup-dom.ts'],
          ...limits,
        },
      },
    ],
  },
});
