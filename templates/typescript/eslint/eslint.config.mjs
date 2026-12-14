// ESLint flat configuration: the recommended rules of ESLint and typescript-eslint for every file, plus the
// recommended Playwright rules for the specs. `npm run lint` checks the project.
import js from '@eslint/js';
import playwright from 'eslint-plugin-playwright';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
  globalIgnores([
    'node_modules/',
    'test-results/',
    'playwright-report/',
    'blob-report/',
    'allure-results/',
    'allure-report/',
    'monocart-report/',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['demo-sut/**/*.mjs'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly', URL: 'readonly' } },
  },
  {
    files: ['tests/**/*.ts'],
    extends: [playwright.configs['flat/recommended']],
  },
);
