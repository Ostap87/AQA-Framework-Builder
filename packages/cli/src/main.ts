#!/usr/bin/env node
import { chmod, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve as resolvePath } from 'node:path';
import { parseArgs } from 'node:util';
import { applyPreset, applyRequiredDefaults, LANGUAGES, parseSelectionDocument, resolve, ResolveError } from '@fb/engine';
import type { Language, Selection } from '@fb/engine';
import { generate, GENERATOR_VERSION, toZip } from '@fb/generator';
import type { FileTree } from '@fb/generator';
import { formatIssue } from './format-issue.ts';
import { loadCatalogFromDir } from './fs-catalog.ts';
import { fsTemplateSource } from './fs-templates.ts';
import { changelogCommand, CHANGELOG_USAGE } from './changelog/command.ts';
import { freshnessCommand, FRESHNESS_USAGE } from './freshness/command.ts';
import type { MavenClient, PomClient } from './freshness/maven.ts';
import type { NpmClient, NpmDownloadsClient, NpmManifestClient } from './freshness/npm.ts';
import type { PypiClient, PypiDownloadsClient, PypiStatusClient } from './freshness/pypi.ts';
import type { EndoflifeClient } from './freshness/python-ci.ts';
import { metricsCommand, METRICS_USAGE } from './metrics/command.ts';
import type { GithubClient } from './metrics/github.ts';
import { statusCommand, STATUS_USAGE } from './status/command.ts';
import { UsageError } from './usage-error.ts';
import { upgradeCommand, UPGRADE_USAGE } from './upgrade/command.ts';
import { validateCommand, VALIDATE_USAGE } from './validate/command.ts';

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

const EXIT_OK = 0;
const EXIT_ERROR = 1;
const EXIT_INVALID_SELECTION = 2;
const EXIT_USAGE = 64;

const CLI_DIR = import.meta.dirname;
const REPO_ROOT = join(CLI_DIR, '..', '..', '..');

const USAGE = `Usage: fb generate --selection <file.json> --out <dir> [--language <id>] [--preset <id>] [--zip] [--catalog <dir>] [--templates <dir>]

  --selection  JSON file with the selection: the wizard's export, a bare selection (project, structure, choices)
               or a generated project's framework-builder.json
  --out        output directory; the project goes to <dir>/<artifactId>/ (or <dir>/<artifactId>.zip with --zip)
  --preset     domain preset id (e.g. medical, finance; see catalog/java/presets): adds its recommended options to the
               selection, as choosing the domain in the wizard does; a "preset" key in the file alone only labels the domain
  --language   ${LANGUAGES.join(', ')} (default: the selection's "language", else java); it picks the default catalog and
               template directories
  --zip        write a ZIP archive instead of a directory tree
  --catalog    catalog directory (default: catalog/<language> in the repository)
  --templates  template directory (default: templates/<language> in the repository)

${FRESHNESS_USAGE}
${METRICS_USAGE}
${STATUS_USAGE}
${CHANGELOG_USAGE}
${VALIDATE_USAGE}
${UPGRADE_USAGE}`;

export { formatIssue };

/** The default catalog and template directories of `language` in the repository at `root` (plan 7a). */
export function languageDirs(language: Language, root: string = REPO_ROOT): { catalog: string; templates: string } {
  return { catalog: join(root, 'catalog', language), templates: join(root, 'templates', language) };
}

function parseLanguage(value: unknown, where: string): Language {
  if (typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)) return value as Language;
  throw new UsageError(`${where} must be one of ${LANGUAGES.join(', ')}, got ${JSON.stringify(value)}.`);
}

/** Resolves `path` below `root`; throws if it would land outside. */
function safeJoin(root: string, path: string): string {
  const target = resolvePath(root, ...path.split('/'));
  const rel = relative(root, target);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error(`Refusing to write outside the target directory: "${path}".`);
  }
  return target;
}

async function writeTree(tree: FileTree, targetDir: string): Promise<void> {
  const root = resolvePath(targetDir);
  for (const [path, file] of tree) {
    const target = safeJoin(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content);
    if (file.mode !== undefined) {
      try {
        await chmod(target, file.mode);
      } catch {
        // The platform does not support unix modes.
      }
    }
  }
}

async function pathKind(path: string): Promise<'missing' | 'file' | 'dir'> {
  try {
    return (await stat(path)).isDirectory() ? 'dir' : 'file';
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing';
    throw error;
  }
}

async function generateCommand(argv: string[], io: Io, root: string): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        selection: { type: 'string' },
        out: { type: 'string' },
        preset: { type: 'string' },
        language: { type: 'string' },
        zip: { type: 'boolean', default: false },
        catalog: { type: 'string' },
        templates: { type: 'string' },
      },
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  if (!values.selection) throw new UsageError('Missing --selection.');
  if (!values.out) throw new UsageError('Missing --out.');

  // Same reader as the wizard's import: export envelope, bare selection or framework-builder.json; BOM ignored.
  const parsed = parseSelectionDocument(await readFile(values.selection, 'utf8'));
  if (!parsed.ok) throw new Error(`${values.selection}: ${parsed.error.en}`);
  // Known keys only (as the browser's import keeps), so a harness `expect` block or any other extra top-level key of
  // the file does not end up in the generated framework-builder.json and the CLI ZIP equals the browser ZIP.
  const { project, structure, choices, moduleRenames, preset } = parsed.selection;
  // Plan 7a: --language, else the file's language, else Java; the key is kept for a non-Java language only.
  const language =
    values.language !== undefined
      ? parseLanguage(values.language, '--language')
      : parsed.selection.language === undefined
        ? 'java'
        : parseLanguage(parsed.selection.language, `The selection's "language"`);
  const selection: Selection = {
    ...(language === 'java' ? {} : { language }),
    project,
    structure,
    choices,
    ...(moduleRenames === undefined ? {} : { moduleRenames }),
    ...(preset === undefined ? {} : { preset }),
  };
  if (typeof selection.project !== 'object' || selection.project === null) {
    throw new Error('The selection file has no "project" object.');
  }

  const dirs = languageDirs(language, root);
  const catalog = await loadCatalogFromDir(values.catalog ?? dirs.catalog);
  const templates = fsTemplateSource(values.templates ?? dirs.templates);

  let tree: FileTree;
  const artifactId = selection.project.artifactId;
  let effective = applyRequiredDefaults(catalog, selection);
  if (values.preset !== undefined) {
    // The wizard's domain choice (plan 3l): adds the preset's recommendations, never removes a choice of the file.
    if (!catalog.presets?.some((p) => p.id === values.preset)) {
      io.stderr(`Unknown domain preset "${values.preset}". Known: ${(catalog.presets ?? []).map((p) => p.id).join(', ')}.\n`);
      return EXIT_INVALID_SELECTION;
    }
    effective = applyPreset(catalog, effective, values.preset).selection;
  }
  try {
    tree = generate(resolve(catalog, effective), templates, { generatorVersion: GENERATOR_VERSION });
  } catch (error) {
    if (error instanceof ResolveError) {
      for (const issue of error.issues) io.stderr(`${formatIssue(issue)}\n`);
      return EXIT_INVALID_SELECTION;
    }
    throw error;
  }

  const out = resolvePath(values.out);
  if (values.zip) {
    const zipPath = join(out, `${artifactId}.zip`);
    if ((await pathKind(zipPath)) !== 'missing') throw new Error(`Target "${zipPath}" already exists.`);
    const bytes = await toZip(tree, artifactId);
    await mkdir(out, { recursive: true });
    await writeFile(zipPath, bytes);
    io.stdout(`${zipPath}\n`);
  } else {
    const target = join(out, artifactId);
    const kind = await pathKind(target);
    if (kind === 'file' || (kind === 'dir' && (await readdir(target)).length > 0)) {
      throw new Error(`Target "${target}" exists and is not empty.`);
    }
    await writeTree(tree, target);
    io.stdout(`${target}\n`);
  }
  return EXIT_OK;
}

/** Test seams: fake registries (Maven Central, npm, PyPI), a fake GitHub and a fixed clock for `fb freshness`, `fb metrics` and `fb status`. */
export interface RunDeps {
  mavenClient?: MavenClient;
  pomClient?: PomClient;
  githubClient?: GithubClient;
  /** The npm registry and downloads API (plan 7i2; tests). */
  npmClient?: NpmClient & NpmManifestClient & NpmDownloadsClient;
  /** PyPI and pypistats.org (plan 9i, N3; tests). */
  pypiClient?: PypiClient & PypiStatusClient & PypiDownloadsClient;
  /** endoflife.date (the Python minors in `fb freshness` of a Python catalog; tests). */
  endoflifeClient?: EndoflifeClient;
  env?: Record<string, string | undefined>;
  now?: () => Date;
  /** Paths in `fb validate` output are relative to it (default: the process's working directory). */
  cwd?: string;
  /** The repository whose catalog/<language>, templates/<language> and harness/combos are the defaults (tests). */
  repoRoot?: string;
}

/** Runs the CLI and returns the process exit code (0 ok, 1 error, 2 invalid selection, 64 usage). */
export async function run(
  argv: string[],
  io: Io = { stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s) },
  deps: RunDeps = {},
): Promise<number> {
  const root = deps.repoRoot ?? REPO_ROOT;
  try {
    const [command, ...rest] = argv;
    if (command === 'generate') return await generateCommand(rest, io, root);
    if (command === 'freshness') {
      return await freshnessCommand(rest, {
        defaultCatalogDir: join(REPO_ROOT, 'catalog', 'java'),
        ...(deps.mavenClient === undefined ? {} : { client: deps.mavenClient }),
        ...(deps.npmClient === undefined ? {} : { npm: deps.npmClient }),
        ...(deps.pypiClient === undefined ? {} : { pypi: deps.pypiClient }),
        ...(deps.githubClient === undefined ? {} : { github: deps.githubClient }),
        ...(deps.endoflifeClient === undefined ? {} : { endoflife: deps.endoflifeClient }),
        ...(deps.env === undefined ? {} : { env: deps.env }),
        repoRoot: root,
        templatesRoot: join(REPO_ROOT, 'templates'),
        ...(deps.now === undefined ? {} : { now: deps.now }),
        stdout: io.stdout,
      });
    }
    if (command === 'metrics') {
      return await metricsCommand(rest, {
        defaultCatalogDir: join(REPO_ROOT, 'catalog', 'java'),
        ...(deps.githubClient === undefined ? {} : { client: deps.githubClient }),
        ...(deps.npmClient === undefined ? {} : { npm: deps.npmClient }),
        ...(deps.pypiClient === undefined ? {} : { pypi: deps.pypiClient }),
        ...(deps.now === undefined ? {} : { now: deps.now }),
        ...(deps.env === undefined ? {} : { env: deps.env }),
        stdout: io.stdout,
      });
    }
    if (command === 'status') {
      return await statusCommand(rest, {
        defaultCatalogDir: join(REPO_ROOT, 'catalog', 'java'),
        ...(deps.githubClient === undefined ? {} : { github: deps.githubClient }),
        ...(deps.mavenClient === undefined ? {} : { maven: deps.mavenClient }),
        ...(deps.pomClient === undefined ? {} : { pom: deps.pomClient }),
        ...(deps.npmClient === undefined ? {} : { npm: deps.npmClient }),
        ...(deps.pypiClient === undefined ? {} : { pypi: deps.pypiClient }),
        ...(deps.now === undefined ? {} : { now: deps.now }),
        ...(deps.env === undefined ? {} : { env: deps.env }),
        stdout: io.stdout,
      });
    }
    if (command === 'changelog') {
      return await changelogCommand(rest, {
        defaultCatalogDir: join(REPO_ROOT, 'catalog', 'java'),
        ...(deps.now === undefined ? {} : { now: deps.now }),
        stdout: io.stdout,
        stderr: io.stderr,
      });
    }
    if (command === 'validate') {
      return await validateCommand(rest, {
        catalogsRoot: join(root, 'catalog'),
        templatesRoot: join(root, 'templates'),
        defaultCombosDir: join(root, 'harness', 'combos'),
        ...(deps.now === undefined ? {} : { now: deps.now }),
        ...(deps.cwd === undefined ? {} : { cwd: deps.cwd }),
        stdout: io.stdout,
      });
    }
    if (command === 'upgrade') return await upgradeCommand(rest, { repoRoot: REPO_ROOT, ...io });
    throw new UsageError(command ? `Unknown command "${command}".` : 'Missing command.');
  } catch (error) {
    if (error instanceof UsageError) {
      io.stderr(`${error.message}\n${USAGE}`);
      return EXIT_USAGE;
    }
    io.stderr(`Error: ${(error as Error).message}\n`);
    return EXIT_ERROR;
  }
}

/** Node.js versions with unflagged type stripping and `import.meta.main` in .ts files (root package.json `engines`). */
export const SUPPORTED_NODE = '^22.18.0 || >=24.3.0';

/**
 * Whether this module is the process entry point. Older Node.js versions leave `import.meta.main` undefined,
 * which would make the CLI exit 0 without doing anything, so that fails loudly instead.
 */
export function isEntryPoint(main: boolean | undefined, nodeVersion: string = process.version): boolean {
  if (typeof main !== 'boolean') {
    throw new Error(`fb needs Node.js ${SUPPORTED_NODE}; ${nodeVersion} does not provide import.meta.main.`);
  }
  return main;
}

if (isEntryPoint(import.meta.main)) {
  process.exitCode = await run(process.argv.slice(2));
}
