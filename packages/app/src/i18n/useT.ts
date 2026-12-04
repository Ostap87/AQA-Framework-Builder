import { createContext, useContext } from 'react';
import type { Lang } from '@fb/engine';
import { DEFAULT_LANG } from '../model/state.ts';
import { UI } from './ui.ts';
import type { UiKey } from './ui.ts';

export type Vars = Record<string, string | number>;

/** Looks up `key` in `lang` and fills `{name}` placeholders; unknown placeholders stay as written. */
export function translate(lang: Lang, key: UiKey, vars?: Vars): string {
  const text = UI[lang][key];
  if (vars === undefined) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

/** Provided by the app root with the current language (`AppState.lang`). */
export const LangContext = createContext<Lang>(DEFAULT_LANG);

export function useT(): (key: UiKey, vars?: Vars) => string {
  const lang = useContext(LangContext);
  return (key, vars) => translate(lang, key, vars);
}
