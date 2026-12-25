/** Written by `vite/catalogs.ts`: every language with the address of its catalog file. */
declare module 'virtual:catalogs' {
  const entries: readonly (import('./model/languages.ts').LanguageInfo & { url: string })[];
  export default entries;
}
