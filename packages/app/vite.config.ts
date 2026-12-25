import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { catalogs, contentSecurityPolicy } from './vite/catalogs.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

export default defineConfig({
  base: process.env.FB_BASE ?? '/',
  plugins: [react(), catalogs(fileURLToPath(new URL('../../catalog', import.meta.url))), contentSecurityPolicy()],
  server: {
    fs: {
      allow: [repoRoot],
      // Vite's defaults, except that two env templates may be served: the template bundle imports
      // templates/<language>/core/.env.example.hbs?raw (the template of a committed sample) and, since plan 7a,
      // templates/typescript/core/.env.{{env}}.hbs?raw (one file per environment). Real env files stay denied.
      deny: [
        '.env',
        '.env.!(example|example[?]*|example.hbs|example.hbs[?]*|[{][{]env[}][}].hbs|[{][{]env[}][}].hbs[?]*)',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
      ],
    },
  },
});
