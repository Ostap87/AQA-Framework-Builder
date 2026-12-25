import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'packages/!(app)',
      {
        extends: './packages/app/vite.config.ts',
        test: { name: 'app', root: 'packages/app', include: ['test/**/*.test.ts'], environment: 'node' },
      },
      {
        extends: './packages/app/vite.config.ts',
        test: {
          name: 'app-dom',
          root: 'packages/app',
          include: ['test/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['test/setup-dom.ts'],
          // As in the CLI and the generator; more than the 10 seconds `waitFor` may take (test/setup-dom.ts).
          testTimeout: 30_000,
        },
      },
    ],
  },
});
