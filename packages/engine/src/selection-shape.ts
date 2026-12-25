import { JAVA_ONLY_FIELDS } from './project.ts';
import { LANGUAGES } from './types.ts';
import type { I18n, ProjectInfo } from './types.ts';

const TEXT_FIELDS = ['name', 'artifactId', 'groupId', 'basePackage', 'version', 'description'] as const satisfies readonly (keyof ProjectInfo)[];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isTextList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** What a JSON value is. */
function kind(value: unknown): I18n {
  if (value === null) return { en: 'null', uk: 'null' };
  if (Array.isArray(value)) return { en: 'a list', uk: 'список' };
  if (typeof value === 'string') return { en: 'a text', uk: 'текст' };
  if (typeof value === 'number') return { en: 'a number', uk: 'число' };
  if (typeof value === 'boolean') return { en: 'true or false', uk: 'true чи false' };
  return { en: 'an object', uk: 'об’єкт' };
}

/**
 * What is wrong with the JSON types of a selection read from a file: a hand-edited or damaged file would otherwise stop
 * the engine with a TypeError. Only the types: `validateSelection` checks the values (also `structure` and
 * `includeExamples`). `language` overrides the file's, as `--language` does. The wizard repairs such a file instead
 * (`sanitize`).
 */
export function selectionShapeProblems(selection: unknown, languageOverride?: string): I18n[] {
  const problems: I18n[] = [];
  const wrong = (path: string, value: unknown, en: string, uk: string) => {
    problems.push(
      value === undefined
        ? { en: `"${path}" is missing: it must be ${en}.`, uk: `Немає поля "${path}": це має бути ${uk}.` }
        : { en: `"${path}" must be ${en}, not ${kind(value).en}.`, uk: `"${path}" має бути ${uk}, а не ${kind(value).uk}.` },
    );
  };
  const text = (path: string, value: unknown) => {
    if (typeof value !== 'string') wrong(path, value, 'a text', 'текст');
  };
  const textList = (path: string, value: unknown, en: string, uk: string, example?: string) => {
    if (isTextList(value)) return;
    if (!Array.isArray(value)) {
      const shown = example ?? JSON.stringify(typeof value === 'string' && value !== '' ? [value] : []);
      wrong(path, value, `${en}, for example ${shown}`, `${uk}, наприклад ${shown}`);
      return;
    }
    const entry = kind(value.find((x) => typeof x !== 'string'));
    problems.push({ en: `"${path}" must be ${en}: one entry is ${entry.en}.`, uk: `"${path}" має бути ${uk}: один з елементів — ${entry.uk}.` });
  };

  const { project, choices, moduleRenames, preset, language: own } = (isRecord(selection) ? selection : {}) as Record<string, unknown>;
  const language = languageOverride ?? own;
  if (language !== undefined && !LANGUAGES.some((l) => l === language)) {
    const shown = typeof language === 'string' ? { en: `"${language}"`, uk: `"${language}"` } : kind(language);
    const list = LANGUAGES.join(', ');
    problems.push({ en: `"language" must be one of ${list}, not ${shown.en}.`, uk: `"language" має бути одним із: ${list}, а не ${shown.uk}.` });
  }
  if (!isRecord(project)) {
    wrong('project', project, 'an object with the project fields', 'об’єкт із полями проєкту');
  } else {
    const isJava = language === undefined || language === 'java';
    for (const field of TEXT_FIELDS) {
      if (project[field] === undefined && !isJava && JAVA_ONLY_FIELDS.includes(field)) continue;
      text(`project.${field}`, project[field]);
    }
    textList('project.environments', project['environments'], 'a list of texts', 'список текстів', '["dev"]');
  }
  if (!isRecord(choices)) {
    wrong('choices', choices, 'an object with a list of option ids for each step', 'об’єкт зі списком id опцій для кожного кроку');
  } else {
    for (const [step, ids] of Object.entries(choices)) {
      if (ids === null) continue; // the engine reads it as "nothing chosen"
      textList(`choices.${step}`, ids, 'a list of option ids', 'список id опцій');
    }
  }
  if (moduleRenames !== undefined) {
    if (!isRecord(moduleRenames)) wrong('moduleRenames', moduleRenames, 'an object of module names', 'об’єкт із назвами модулів');
    else for (const [name, value] of Object.entries(moduleRenames)) text(`moduleRenames.${name}`, value);
  }
  if (preset !== undefined) text('preset', preset);
  return problems;
}
