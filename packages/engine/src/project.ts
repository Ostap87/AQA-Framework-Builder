import type { I18n, Language, ProjectInfo } from './types.ts';
import { isReservedWindowsName } from './windows-names.ts';

// Ukrainian transliteration: KMU resolution No. 55 (2010-01-27).
const UK_SIMPLE: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'y', і: 'i',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch',
  // Russian-only letters, so mixed input does not vanish.
  ы: 'y', э: 'e', ъ: '',
};
// Letters with a word-initial form and a form elsewhere: [initial, other].
const UK_POSITIONAL: Record<string, [string, string]> = {
  є: ['ye', 'ie'], ї: ['yi', 'i'], й: ['y', 'i'], ю: ['yu', 'iu'], я: ['ya', 'ia'],
};
const APOSTROPHES = new Set(["'", '\u2019', '\u02BC', 'ь']);

function transliterate(input: string): string {
  const s = Array.from(input.normalize('NFC').toLowerCase());
  let out = '';
  let prevLetter = false; // apostrophes and soft sign do not break a word
  for (let i = 0; i < s.length; i++) {
    const ch = s[i] as string;
    if (APOSTROPHES.has(ch)) continue;
    if (ch === 'з' && s[i + 1] === 'г') {
      out += 'zgh';
      i++;
      prevLetter = true;
      continue;
    }
    const positional = UK_POSITIONAL[ch];
    if (positional) {
      out += positional[prevLetter ? 1 : 0];
      prevLetter = true;
    } else if (ch in UK_SIMPLE) {
      out += UK_SIMPLE[ch];
      prevLetter = true;
    } else {
      const ascii = ch.normalize('NFKD').replace(/[^\x00-\x7f]/g, '');
      out += ascii;
      prevLetter = /\p{L}/u.test(ch);
    }
  }
  return out;
}

export function deriveArtifactId(name: string): string {
  return transliterate(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, 64)
    .replace(/-+$/, '');
}

const JAVA_KEYWORDS = new Set([
  'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class', 'const',
  'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final', 'finally', 'float',
  'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int', 'interface', 'long', 'native',
  'new', 'package', 'private', 'protected', 'public', 'return', 'short', 'static', 'strictfp',
  'super', 'switch', 'synchronized', 'this', 'throw', 'throws', 'transient', 'try', 'void',
  'volatile', 'while', '_', 'true', 'false', 'null',
]);

export function derivePackage(groupId: string, artifactId: string): string {
  const segments = [...groupId.split('.'), artifactId.replace(/-/g, '')].filter((s) => s !== '');
  return segments.map((s) => (JAVA_KEYWORDS.has(s) || /^[0-9]/.test(s) ? `_${s}` : s)).join('.');
}

const GROUP_ID = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;
const ARTIFACT_ID = /^[a-z][a-z0-9-]{1,63}$/;
const JAVA_IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?(\+[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*)?$/;
const ENVIRONMENT = /^[a-z][a-z0-9-]*$/;
// Line breaks would end a `//` or `#` comment in a generated CI file and make the rest executable.
const CONTROL_CHARS = /[\u0000-\u001f\u007f\u0085\u2028\u2029]/;

/**
 * Project fields only a Java project uses (plan 7b): a TypeScript project has no Maven coordinates or packages, so the
 * wizard hides them and they are not validated; the selection keeps them, so switching back to Java restores them.
 */
export const JAVA_ONLY_FIELDS: readonly (keyof ProjectInfo)[] = ['groupId', 'basePackage'];

/** Whether a project of `language` uses `field` (every field but {@link JAVA_ONLY_FIELDS} outside Java). */
export function usesProjectField(language: Language, field: keyof ProjectInfo): boolean {
  return language === 'java' || !JAVA_ONLY_FIELDS.includes(field);
}

export function validateProject(
  p: ProjectInfo,
  language: Language = 'java',
): { field: keyof ProjectInfo; message: I18n }[] {
  const errors: { field: keyof ProjectInfo; message: I18n }[] = [];
  const add = (field: keyof ProjectInfo, en: string, uk: string) => {
    if (usesProjectField(language, field)) errors.push({ field, message: { en, uk } });
  };

  if (p.name.trim() === '') {
    add('name', 'Project name must not be empty.', 'Назва проєкту не може бути порожньою.');
  } else if (CONTROL_CHARS.test(p.name)) {
    add(
      'name',
      'Project name must be a single line without control characters.',
      'Назва проєкту має бути одним рядком без керівних символів.',
    );
  } else if (isReservedWindowsName(p.name)) {
    add(
      'name',
      `Project name "${p.name}" is a reserved device name on Windows. Choose another one, for example "${p.name.trim().split('.')[0]!.trimEnd()} tests".`,
      `Назва проєкту "${p.name}" — зарезервоване ім’я пристрою у Windows. Оберіть іншу, наприклад "${p.name.trim().split('.')[0]!.trimEnd()} tests".`,
    );
  }
  if (CONTROL_CHARS.test(p.description)) {
    add(
      'description',
      'Description must be a single line without control characters.',
      'Опис має бути одним рядком без керівних символів.',
    );
  }
  if (!ARTIFACT_ID.test(p.artifactId)) {
    add(
      'artifactId',
      'Artifact ID must be 2-64 characters: lowercase letters, digits and dashes, starting with a letter.',
      'Artifact ID має містити 2-64 символи: малі латинські літери, цифри та дефіси, починатися з літери.',
    );
  } else if (isReservedWindowsName(p.artifactId)) {
    add(
      'artifactId',
      `Artifact ID "${p.artifactId}" is a reserved device name on Windows, so the project folder could not be created there. Choose another one, for example ${p.artifactId}-tests.`,
      `Artifact ID "${p.artifactId}" — зарезервоване ім’я пристрою у Windows, тож теку проєкту там не вдасться створити. Оберіть інший, наприклад ${p.artifactId}-tests.`,
    );
  }
  if (!GROUP_ID.test(p.groupId)) {
    add(
      'groupId',
      'Group ID must be a dotted lowercase name with at least two segments, for example com.example.',
      'Group ID має бути іменем з малих літер, розділеним крапками, щонайменше з двох частин, наприклад com.example.',
    );
  }
  // A file of another language may leave the Java-only fields out (selection-shape.ts).
  const segments = usesProjectField(language, 'basePackage') ? p.basePackage.split('.') : [];
  const badSegment = segments.find((s) => !JAVA_IDENT.test(s) || JAVA_KEYWORDS.has(s));
  if (badSegment !== undefined) {
    add(
      'basePackage',
      badSegment === ''
        ? 'Base package must be a dotted list of valid Java identifiers.'
        : `Base package segment "${badSegment}" is not a valid Java identifier or is a reserved word.`,
      badSegment === ''
        ? 'Базовий пакет має бути списком коректних Java-ідентифікаторів через крапку.'
        : `Частина базового пакета "${badSegment}" не є коректним Java-ідентифікатором або є зарезервованим словом.`,
    );
  }
  const deviceSegment = badSegment === undefined ? segments.find(isReservedWindowsName) : undefined;
  if (deviceSegment !== undefined) {
    add(
      'basePackage',
      `Base package segment "${deviceSegment}" is a reserved device name on Windows, so its folder could not be created there.`,
      `Частина базового пакета "${deviceSegment}" — зарезервоване ім’я пристрою у Windows, тож її теку там не вдасться створити.`,
    );
  }
  if (!SEMVER.test(p.version)) {
    add(
      'version',
      'Version must follow semantic versioning, for example 1.0.0 or 1.0.0-SNAPSHOT.',
      'Версія має відповідати семантичному версіюванню, наприклад 1.0.0 або 1.0.0-SNAPSHOT.',
    );
  }
  if (p.environments.length === 0) {
    add(
      'environments',
      'At least one environment is required.',
      'Потрібне щонайменше одне середовище.',
    );
  } else {
    const bad = p.environments.find((e) => !ENVIRONMENT.test(e));
    if (bad !== undefined) {
      add(
        'environments',
        `Environment "${bad}" must use lowercase letters, digits and dashes, starting with a letter.`,
        `Середовище "${bad}" має містити малі літери, цифри та дефіси і починатися з літери.`,
      );
    }
    const device = p.environments.find(isReservedWindowsName);
    if (device !== undefined) {
      add(
        'environments',
        `Environment "${device}" is a reserved device name on Windows, so its configuration file could not be created there.`,
        `Середовище "${device}" — зарезервоване ім’я пристрою у Windows, тож його файл конфігурації там не вдасться створити.`,
      );
    }
    const dup = p.environments.find((e, i) => p.environments.indexOf(e) !== i);
    if (dup !== undefined) {
      add('environments', `Environment "${dup}" is listed more than once.`, `Середовище "${dup}" вказано більше одного разу.`);
    }
  }
  // A selection file is only shape-checked when read, so a non-boolean here would be generated as truthy/falsy.
  if (typeof (p.includeExamples as unknown) !== 'boolean') {
    add(
      'includeExamples',
      'Include examples must be true or false.',
      'Поле «Додати приклади тестів» має бути true або false.',
    );
  }
  return errors;
}
