import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { validateCatalog } from '@fb/engine';
import type { Catalog } from '@fb/engine';
import { sdkImageOf } from '@fb/generator';
import { addEntry, CHANGELOG_MD, CHANGELOG_YAML, writeChangelogFiles } from '../changelog/files.ts';
import type { EntryInput } from '../changelog/files.ts';
import { loadCatalogFromDir, loadOptionFiles, loadSchemas } from '../fs-catalog.ts';
import { catalogLanguageOf } from '../language-support.ts';
import { httpGithubClient } from '../metrics/github.ts';
import type { GithubClient } from '../metrics/github.ts';
import { UsageError } from '../usage-error.ts';
import { applyReport, nextCatalogVersion, plannedEdits, reviewNotes, setCatalogVersion, templateNotes } from './apply.ts';
import type { TemplateFile } from './apply.ts';
import { catalogDotnetMajors, catalogPythonMinors, checkFreshness } from './check.ts';
import type { FreshnessReport } from './check.ts';
import { checkDotnetCi, DOTNET_PIN_FILES, DOTNET_PIN_SOURCES, httpImageTagsClient } from './dotnet-ci.ts';
import type { ImageTagsClient } from './dotnet-ci.ts';
import { generatorPins } from './generator-pins.ts';
import { httpMavenClient } from './maven.ts';
import type { MavenClient } from './maven.ts';
import { httpNpmClient } from './npm.ts';
import type { NpmClient } from './npm.ts';
import { httpNugetClient } from './nuget.ts';
import type { NugetClient } from './nuget.ts';
import { httpPypiClient } from './pypi.ts';
import type { PypiClient } from './pypi.ts';
import { checkPythonCi, httpEndoflifeClient, pinSourceFiles } from './python-ci.ts';
import type { EndoflifeClient } from './python-ci.ts';
import { packageRegistryOf } from './targets.ts';
import { renderMarkdown, summaryCounts } from './report.ts';
import type { FullReport } from './report.ts';

export const FRESHNESS_USAGE = `Usage: fb freshness [--apply] [--catalog <dir>] [--today YYYY-MM-DD] [--min-age-days <n>] [--json <file>] [--markdown <file>]

  Checks every catalog version against Maven Central (plan 4, C2), and the Gradle plugin versions against the Gradle
  Plugin Portal (plan 6b), and reports newer releases on the same line. npm packages and package managers of a catalog
  (packages, packageManager; plan 7i2) are checked against the npm registry, with engines.node kept for the catalog's
  Node.js majors. A Python catalog (plan 9i) checks its packages and package managers against PyPI instead, with
  Requires-Python kept for the catalog's Python minors, and reports (never applies) the setup-uv and setup-python pins
  against GitHub and the catalog's Python minors against endoflife.date. A C# catalog (plan 10i) checks its packages
  against nuget.org: listed, not deprecated releases that keep the catalog's target frameworks and whose licence the
  rules of the harness audit allow (a package whose licence is not allowed is reported, never bumped); it reports the
  setup-dotnet pins, the Microsoft images and the .NET versions the same way. Set GITHUB_TOKEN or GH_TOKEN for the GitHub API.
  --apply         write the bumps into the catalog (option YAML versions, verifiedAt, catalogVersion, changelog entry)
  --catalog       catalog directory (default: catalog/java in the repository)
  --today         the run date (default: today, UTC)
  --min-age-days  hold back releases younger than this many days (default: 3, G11)
  --json          write the JSON report to <file>
  --markdown      write the Markdown report to <file> (default: print it)
`;

/** The changelog entry of a freshness release (R-C6): one note per applied bump. */
export function freshnessEntry(checked: FreshnessReport, today: string): EntryInput {
  const registries = checked.registries;
  const from =
    registries === undefined
      ? { en: 'Maven Central', uk: 'Maven Central' }
      : registries.includes('nuget')
        ? registries.includes('maven')
          ? { en: 'Maven Central and nuget.org', uk: 'Maven Central і nuget.org' }
          : { en: 'nuget.org', uk: 'nuget.org' }
      : registries.includes('pypi')
        ? registries.includes('maven')
          ? { en: 'Maven Central and PyPI', uk: 'Maven Central і PyPI' }
          : { en: 'PyPI', uk: 'PyPI' }
        : registries.includes('maven')
          ? { en: 'Maven Central and the npm registry', uk: 'Maven Central і реєстру npm' }
          : { en: 'the npm registry', uk: 'реєстру npm' };
  const bumps = checked.groups.filter((g) => g.status === 'bump' && g.proposed !== undefined);
  const notes = bumps.map((g) => {
    const options = [...new Set(g.targets.map((t) => t.optionId))].sort().join(', ');
    const what = g.coordinates.length > 0 ? g.coordinates.map((c) => `\`${c}\``).join(', ') : options;
    return { en: `${what} ${g.version} → ${g.proposed} (options: ${options}).`, uk: `${what} ${g.version} → ${g.proposed} (опції: ${options}).` };
  });
  return {
    date: today,
    source: 'freshness bot',
    summary: {
      en: `Freshness bot: ${bumps.length} version bump(s) from ${from.en}.`,
      uk: `Бот свіжості: оновлено версій із ${from.uk}: ${bumps.length}.`,
    },
    notes,
  };
}

export interface FreshnessDeps {
  defaultCatalogDir: string;
  client?: MavenClient;
  /** The npm registry (plan 7i2); default: registry.npmjs.org. */
  npm?: NpmClient;
  /** PyPI (plan 9i, N3) for a Python catalog; default: pypi.org. */
  pypi?: PypiClient;
  /** nuget.org (plan 10i) for a C# catalog; default: api.nuget.org. */
  nuget?: NugetClient;
  /** The Microsoft container registry (the images in a C# catalog's report); default: mcr.microsoft.com. */
  imageTags?: ImageTagsClient;
  /** GitHub (the setup-uv / setup-python pins of a Python catalog's report); default: api.github.com with `env`'s token. */
  github?: GithubClient;
  /** endoflife.date (the Python minors or .NET versions of a Python or C# catalog's report); default: endoflife.date. */
  endoflife?: EndoflifeClient;
  /** The repository whose generator, templates and workflows pin the Python and .NET CI actions; absent: no action is checked. */
  repoRoot?: string;
  /** The environment the GitHub token is read from (default: `process.env`). */
  env?: Record<string, string | undefined>;
  /**
   * The repository's `templates` folder (plan 7i2): `<templatesRoot>/<catalog language>` is searched for mentions of
   * bumped npm versions (review notes). Absent: no search.
   */
  templatesRoot?: string;
  /** The clock, read only when `--today` is missing. */
  now?: () => Date;
  stdout: (text: string) => void;
}

export async function freshnessCommand(argv: string[], deps: FreshnessDeps): Promise<number> {
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        apply: { type: 'boolean', default: false },
        catalog: { type: 'string' },
        today: { type: 'string' },
        'min-age-days': { type: 'string', default: '3' },
        json: { type: 'string' },
        markdown: { type: 'string' },
      },
      strict: true,
    }));
  } catch (error) {
    throw new UsageError((error as Error).message);
  }
  const today = values.today ?? (deps.now ?? (() => new Date()))().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) throw new UsageError(`--today must be YYYY-MM-DD, got "${today}".`);
  const minAgeDays = Number(values['min-age-days']);
  if (!Number.isInteger(minAgeDays) || minAgeDays < 0) throw new UsageError('--min-age-days must be a whole number of days.');

  const dir = values.catalog ?? deps.defaultCatalogDir;
  const language = await catalogLanguageOf(dir);
  const registry = packageRegistryOf(language);
  const files = await loadOptionFiles(dir);
  const catalogJsonPath = join(dir, 'catalog.json');
  const catalogJson = await readFile(catalogJsonPath, 'utf8');
  const catalogVersion = (JSON.parse(catalogJson) as { catalogVersion: string }).catalogVersion;

  // The generator constants are Maven plugin versions: checked for a catalog with Maven artifacts only (plan 7i2).
  const hasArtifacts = files.some((f) => (f.option.versions ?? []).some((v) => (v.artifacts ?? []).length > 0));
  const checked = await checkFreshness(files, deps.client ?? httpMavenClient(), {
    today,
    minAgeDays,
    generatorPins: hasArtifacts ? generatorPins() : [],
    packageRegistry: registry,
    ...(registry === 'nuget' ? { nuget: deps.nuget ?? httpNugetClient() } : registry === 'pypi' ? { pypi: deps.pypi ?? httpPypiClient() } : { npm: deps.npm ?? httpNpmClient() }),
  });
  const changedOptions = [...plannedEdits(checked).keys()].sort();
  const catalog = await loadCatalogFromDir(dir);
  const templates = checked.registries !== undefined && deps.templatesRoot !== undefined ? await templateFiles(deps.templatesRoot, catalog.language) : [];
  const changelogFiles = catalog.changelog === undefined ? [] : [CHANGELOG_YAML, CHANGELOG_MD];
  const report: FullReport = {
    ...checked,
    catalogVersion,
    ...(changedOptions.length === 0 ? {} : { nextCatalogVersion: nextCatalogVersion(catalogVersion) }),
    applied: false,
    changedFiles: changedOptions.length === 0 ? [] : ['catalog.json', ...changedOptions, ...changelogFiles],
    reviewNotes: checked.registries === undefined ? reviewNotes(files, checked) : [...reviewNotes(files, checked), ...templateNotes(templates, checked)],
  };
  if (registry === 'nuget') {
    const env = deps.env ?? process.env;
    const token = env['GITHUB_TOKEN'] || env['GH_TOKEN'] || undefined;
    const majors = catalogDotnetMajors(files);
    report.dotnetCi = await checkDotnetCi({
      github: deps.github ?? httpGithubClient(token === undefined ? {} : { token }),
      endoflife: deps.endoflife ?? httpEndoflifeClient(),
      imageTags: deps.imageTags ?? httpImageTagsClient(),
      files: deps.repoRoot === undefined ? [] : await pinSourceFiles(deps.repoRoot, DOTNET_PIN_SOURCES, DOTNET_PIN_FILES),
      sdkImages: sdkImages(majors),
      catalogMajors: majors,
      today,
    });
  }
  if (registry === 'pypi') {
    const env = deps.env ?? process.env;
    const token = env['GITHUB_TOKEN'] || env['GH_TOKEN'] || undefined;
    report.pythonCi = await checkPythonCi({
      github: deps.github ?? httpGithubClient(token === undefined ? {} : { token }),
      endoflife: deps.endoflife ?? httpEndoflifeClient(),
      files: deps.repoRoot === undefined ? [] : await pinSourceFiles(deps.repoRoot),
      catalogMinors: catalogPythonMinors(files),
      today,
    });
  }

  if (values.apply && report.nextCatalogVersion !== undefined) {
    const applied = applyReport(files, checked);
    const byId = new Map(applied.map((f) => [f.option.id, f.option]));
    const edited: Catalog = { ...catalog, catalogVersion: report.nextCatalogVersion, options: catalog.options.map((o) => byId.get(o.id) ?? o) };
    // R-C6 (plan 5b): the bot records its release in the catalog changelog.
    if (catalog.changelog !== undefined) edited.changelog = addEntry(edited, freshnessEntry(checked, today));
    const issues = validateCatalog(edited, await loadSchemas(dir));
    if (issues.length > 0) {
      throw new Error(`The bumped catalog does not validate; nothing was written:\n${issues.map((i) => `  ${i.optionId ?? ''}: ${i.message}`).join('\n')}`);
    }
    for (const file of applied) await writeFile(join(dir, ...file.path.split('/')), file.text);
    await writeFile(catalogJsonPath, setCatalogVersion(catalogJson, report.nextCatalogVersion));
    if (edited.changelog !== undefined) await writeChangelogFiles(dir, edited.changelog, edited.language, edited.title?.en);
    report.applied = true;
  }

  const markdown = renderMarkdown(report);
  if (values.json !== undefined) await writeFile(values.json, `${JSON.stringify(report, null, 2)}\n`);
  if (values.markdown !== undefined) await writeFile(values.markdown, markdown);
  if (values.markdown === undefined) deps.stdout(markdown);
  else {
    const counts = summaryCounts(report);
    deps.stdout(
      `freshness ${today}: ${counts.bump} bump(s)${report.applied ? ' applied' : ''}, ${counts.pin} pin(s), ${counts.held} held, ` +
        `${counts.heldBack} held back, ${report.registries === undefined ? '' : report.registries.includes('nuget') ? `${counts.targetFrameworks} held for the target frameworks, ${counts.licence} with a licence not allowed, ` : report.registries.includes('pypi') ? `${counts.requiresPython} held for requires-python, ` : `${counts.engines} held for engines, `}${counts.error} error(s), ${counts.newLine} new line(s)\n`,
    );
  }
  return 0;
}

/** The SDK image the generator writes for each catalog version; a version it has no image for is left out. */
function sdkImages(majors: number[]): { image: string; file: string }[] {
  return majors.flatMap((major) => {
    try {
      return [{ image: sdkImageOf(major), file: 'packages/generator/src/csharp/generate-cs.ts' }];
    } catch {
      return [];
    }
  });
}

/** Every text file below `<root>/<language>` (plan 7i2), with its path relative to the parent of `root`; none when missing. */
async function templateFiles(root: string, language: string): Promise<TemplateFile[]> {
  const base = join(root, language);
  let entries;
  try {
    entries = await readdir(base, { recursive: true, withFileTypes: true });
  } catch {
    return [];
  }
  const files: TemplateFile[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || /\.(png|jpe?g|gif|ico|jar|zip)$/i.test(entry.name)) continue;
    const full = join(entry.parentPath, entry.name);
    files.push({ path: relative(join(root, '..'), full).split(sep).join('/'), text: await readFile(full, 'utf8') });
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
