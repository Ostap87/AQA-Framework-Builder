import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  base: process.env.FB_BASE ?? '/',
  plugins: [react()],
  server: { fs: { allow: [repoRoot] } },
});
