import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  base: process.env.FB_BASE ?? '/',
  plugins: [react()],
  server: {
    fs: {
      allow: [repoRoot],
      // Vite's defaults, except that `.env.example` may be served: the template bundle imports
      // templates/java/core/.env.example.hbs?raw (the template of a committed sample). Real env files stay denied.
      deny: ['.env', '.env.!(example|example[?]*|example.hbs|example.hbs[?]*)', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**'],
    },
  },
});
