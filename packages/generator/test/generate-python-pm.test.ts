import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { resolve } from '@fb/engine';
import type { Catalog, ResolvedProject, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { pythonCatalogText, pythonPackageManagerOf } from '../src/python/package-manager.ts';

// Plan 9b, Task E: the package manager step of Python projects (uv by default, Poetry, pip).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const selection = (choices: Record<string, string[]>): Selection => ({ ...defaults, choices: { ...defaults.choices, ...choices } });
const resolved = (choices: Record<string, string[]>): ResolvedProject => resolve(catalog, selection(choices));
const gen = (choices: Record<string, string[]>): FileTree => generate(resolved(choices), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};

const CI_FILES: Record<string, { file: string; yaml: boolean; vcs: string }> = {
  'github-actions': { file: '.github/workflows/tests.yml', yaml: true, vcs: 'github' },
  'gitlab-ci': { file: '.gitlab-ci.yml', yaml: true, vcs: 'gitlab' },
  jenkins: { file: 'Jenkinsfile', yaml: false, vcs: 'github' },
  'azure-pipelines': { file: 'azure-pipelines.yml', yaml: true, vcs: 'azure-repos' },
  circleci: { file: '.circleci/config.yml', yaml: true, vcs: 'github' },
  teamcity: { file: '.teamcity/settings.kts', yaml: false, vcs: 'github' },
  'bitbucket-pipelines': { file: 'bitbucket-pipelines.yml', yaml: true, vcs: 'bitbucket' },
};
const FULL = { quality: ['ruff', 'mypy'], learning: ['tutorial-en'] };
/** A command of uv in a generated text (not the word in prose such as "uv.lock" or "instead of uv"). */
const UV_COMMAND = /\buv (sync|run|lock|cache)\b|\buvx\b|setup-uv|astral\.sh\/uv/;
/** A generated document without the parts that quote the catalog texts (they name uv): README's stack table, TUTORIAL's stack. */
const ownText = (tree: FileTree, path: string): string =>
  text(tree, path)
    .split('\n## Technology stack\n')[0]!
    .replace(/\n## 4\. [^\n]*\n[\s\S]*?(?=\n## 5\. )/, '');

describe('Python package manager (plan 9b, Task E)', () => {
  it('uv without a choice: the uv table of plan 9a', () => {
    const pm = pythonPackageManagerOf(resolved({}));
    expect(pm).toMatchObject({ name: 'uv', title: 'uv', lockFile: 'uv.lock', lockOnly: 'uv lock', run: 'uv run ' });
    expect(pm.version).toMatch(/^[0-9]+\.[0-9]+\.[0-9]+$/);
    const tree = gen(FULL);
    expect(text(tree, 'pyproject.toml')).toContain('[tool.uv]\npackage = false\n');
    expect(text(tree, 'init-git.sh')).toContain('if ! uv lock; then');
    expect(tree.get('init-git.sh')?.mode).toBe(0o755);
    expect(text(tree, 'init-git.ps1')).toContain("if (-not (Test-Path -Path 'uv.lock')) {");
    expect(text(tree, 'README.md')).toContain('\nuv sync\n');
    expect(tree.has('poetry.toml')).toBe(false);
  });

  it('Poetry: package-mode = false, .venv in the project, poetry commands and poetry.lock', () => {
    const pm = pythonPackageManagerOf(resolved({ buildtool: ['poetry'] }));
    expect(pm).toMatchObject({ name: 'poetry', title: 'Poetry', version: '2.5.3', lockFile: 'poetry.lock', lockOnly: 'poetry lock', run: 'poetry run ' });
    const tree = gen({ buildtool: ['poetry'], ...FULL });
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).toContain('[tool.poetry]\npackage-mode = false\n');
    expect(pyproject).not.toContain('[tool.uv]');
    expect(pyproject).toContain('[dependency-groups]\ndev = [');
    expect(text(tree, 'poetry.toml')).toContain('[virtualenvs]\nin-project = true\n');
    expect(text(tree, '.gitignore')).toContain('.venv/\n');
    const sh = text(tree, 'init-git.sh');
    expect(sh).toContain('if [ ! -f poetry.lock ]; then');
    expect(sh).toContain('if ! poetry lock; then');
    expect(text(tree, 'init-git.ps1')).toContain('        poetry lock\n');
    for (const path of ['README.md', 'TUTORIAL.md']) {
      const doc = ownText(tree, path);
      expect(doc, path).toContain('poetry install');
      expect(doc, path).toContain('poetry sync');
      expect(doc, path).toContain('poetry run pytest -m smoke');
      expect(doc, path).toContain('pipx install poetry==2.5.3');
      expect(doc, path).not.toMatch(UV_COMMAND);
    }
    expect(text(tree, 'README.md')).toContain('Test automation framework on Python 3.14 with pytest');
    expect(text(tree, 'README.md')).toContain(', managed with Poetry 2.5.3.');
    expect(text(tree, '.github/pull_request_template.md')).toContain('`poetry run pytest -m smoke`');
    expect(text(tree, 'demo_sut/server.py')).toContain('`poetry run python -m demo_sut.server [port]`');
  });

  it('pip: a venv with the pinned pip, the dev group, no lockfile and no tool section', () => {
    const pm = pythonPackageManagerOf(resolved({ buildtool: ['pip'] }));
    expect(pm).toMatchObject({ name: 'pip', title: 'pip', version: '26.3.1', lockFile: '', lockOnly: '', run: '' });
    const tree = gen({ buildtool: ['pip'], ...FULL });
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).not.toMatch(/\[tool\.(uv|poetry)\]/);
    expect(pyproject).not.toContain('\n\n\n');
    expect(pyproject).toContain('"smoke: fast, essential checks (pytest -m smoke)"');
    const sh = text(tree, 'init-git.sh');
    expect(sh).not.toMatch(/lock/);
    expect(sh).toContain('git add -A\n');
    expect(text(tree, 'init-git.ps1')).not.toMatch(/lock/);
    const readme = text(tree, 'README.md');
    expect(readme).toContain(
      'python3.14 -m venv .venv    # Git Bash on Windows: py -3.14 -m venv .venv\n. .venv/bin/activate          # Git Bash on Windows: . .venv/Scripts/activate\npython -m pip install pip==26.3.1\npip install --group dev\n',
    );
    // QE1: no Activate.ps1, which the default execution policy (Restricted) blocks; the installs name the .venv interpreter.
    expect(readme).toContain(
      'py -3.14 -m venv .venv\n.venv\\Scripts\\python -m pip install pip==26.3.1\n.venv\\Scripts\\python -m pip install --group dev\n$env:PATH = "$PWD\\.venv\\Scripts;$env:PATH"',
    );
    for (const path of ['README.md', 'TUTORIAL.md']) expect(text(tree, path), path).not.toContain('Activate.ps1');
    expect(readme).toContain('pip writes no lock file');
    expect(readme).toContain('\npytest -m smoke\n');
    for (const path of ['README.md', 'TUTORIAL.md']) expect(ownText(tree, path), path).not.toMatch(UV_COMMAND);
    expect(tree.has('poetry.toml')).toBe(false);
  });

  for (const [ci, { file, yaml, vcs }] of Object.entries(CI_FILES)) {
    it(`${ci}: the CI file installs and runs with Poetry and with pip`, () => {
      const poetry = text(gen({ buildtool: ['poetry'], vcs: [vcs], ci: [ci], ...FULL }), file);
      const pip = text(gen({ buildtool: ['pip'], vcs: [vcs], ci: [ci], ...FULL }), file);
      for (const [name, content] of [['poetry', poetry], ['pip', pip]] as const) {
        expect(content, `${ci} ${name}`).not.toMatch(UV_COMMAND);
        expect(content, `${ci} ${name}`).not.toContain('.uv/');
        expect(content, `${ci} ${name}`).not.toMatch(/\n\n\n/);
        if (yaml) expect(() => parse(content), `${ci} ${name}`).not.toThrow();
      }
      expect(poetry).toContain('poetry==2.5.3');
      // RE1: CI syncs .venv with poetry.lock (Poetry 2.x), so packages removed from it leave a cached or kept .venv too.
      expect(poetry).toContain('poetry sync');
      expect(poetry).not.toContain('poetry install');
      expect(poetry).toMatch(/poetry run pytest -m smoke/);
      // RE2: the agents run python3.14 -m venv, which Debian and Ubuntu ship in python3.14-venv.
      if (ci === 'jenkins' || ci === 'teamcity') {
        for (const content of [poetry, pip]) expect(content, ci).toContain('python3.14-venv');
        const uv = text(gen({ vcs: [vcs], ci: [ci], ...FULL }), file);
        expect(uv, ci).not.toContain('-venv');
      }
      // RI4: a kept checkout (TeamCity, a Jenkins workspace) gets a fresh .venv on every build.
      expect(pip).toContain('-m venv --clear .venv');
      expect(pip).toContain('pip install pip==26.3.1');
      expect(pip).toContain('pip install --group dev');
      expect(pip).toContain('.venv/bin/pytest -m smoke');
      expect(pip).toContain('.venv/bin/ruff check .');
    });
  }

  it('the container CI files run in the official Python image with Poetry and pip', () => {
    const image = (ci: string, buildtool: string): unknown => {
      const doc = parse(text(gen({ buildtool: [buildtool], vcs: [CI_FILES[ci]!.vcs], ci: [ci] }), CI_FILES[ci]!.file)) as Record<string, any>;
      return ci === 'gitlab-ci' ? doc.default.image : ci === 'circleci' ? doc.executors.python.docker[0].image : doc.image;
    };
    for (const ci of ['gitlab-ci', 'circleci', 'bitbucket-pipelines']) {
      expect(image(ci, 'poetry'), ci).toBe('python:3.14-trixie');
      expect(image(ci, 'pip'), ci).toBe('python:3.14-trixie');
    }
  });

  it('GitHub Actions: setup-python with the Poetry or pip cache', () => {
    const steps = (buildtool: string): Array<Record<string, any>> =>
      (parse(text(gen({ buildtool: [buildtool] }), '.github/workflows/tests.yml')) as Record<string, any>).jobs.tests.steps;
    const poetry = steps('poetry');
    const setup = poetry.findIndex((s) => s.uses === 'actions/setup-python@v7.1.0');
    expect(poetry.findIndex((s) => s.run === 'pipx install poetry==2.5.3')).toBeLessThan(setup);
    expect(poetry[setup]!.with).toEqual({ 'python-version-file': '.python-version', cache: 'poetry', 'cache-dependency-path': 'pyproject.toml\npoetry.lock\n' });
    expect(steps('pip').find((s) => s.uses === 'actions/setup-python@v7.1.0')!.with['cache-dependency-path']).toBe('pyproject.toml');
    expect(steps('pip').find((s) => s.uses === 'actions/setup-python@v7.1.0')!.with.cache).toBe('pip');
  });

  it('GitHub Actions: setup-uv is pinned by the commit of its tag', () => {
    const workflow = text(gen({}), '.github/workflows/tests.yml');
    expect(workflow).toContain('      - uses: astral-sh/setup-uv@36300bab3f61b84e19f32b6bd26b7897f3c7e951 # v10.4.2\n');
    expect(workflow).not.toMatch(/uses: [^\s@]+@v10/);
  });

  it('a two-part PEP 440 version (pip 27.0) is a pin', () => {
    const pip = resolved({ buildtool: ['pip'] });
    const options = pip.options.map((o) => (o.option.step === 'buildtool' ? { ...o, variant: { ...o.variant, packageManager: 'pip@27.0' } } : o));
    expect(pythonPackageManagerOf({ ...pip, options })).toMatchObject({ name: 'pip', version: '27.0', titleVersion: 'pip 27.0' });
    expect(text(generate({ ...pip, options }, TEMPLATES, META), 'README.md')).toContain('\n.venv\\Scripts\\python -m pip install pip==27.0\n');
    expect(() => pythonPackageManagerOf({ ...pip, options: pip.options.map((o) => (o.option.step === 'buildtool' ? { ...o, variant: { ...o.variant, packageManager: 'pip@27' } } : o)) })).toThrow(/pip@27/);
  });

  it('the catalog texts in README and TUTORIAL name the chosen tool, and stay as they are with uv', () => {
    const flat = (t: string): string => t.replace(/\s+/g, ' ').trim();
    const texts = [
      ...catalog.steps.filter((s) => s.id !== 'buildtool').flatMap((s) => [s.learn?.en ?? '', s.learn?.uk ?? '']),
      ...catalog.options.filter((o) => o.step !== 'buildtool').flatMap((o) => [o.summary.en, o.summary.uk]),
    ].map(flat);
    const uv = pythonPackageManagerOf(resolved({}));
    for (const t of texts) expect(pythonCatalogText(uv, t)).toBe(t);
    for (const tool of ['poetry', 'pip']) {
      const pm = pythonPackageManagerOf(resolved({ buildtool: [tool] }));
      for (const t of texts) expect(pythonCatalogText(pm, t), `${tool}: ${t}`).not.toMatch(/\buv\b/);
      for (const learning of ['tutorial-en', 'tutorial-uk']) {
        const tree = gen({ buildtool: [tool], quality: ['ruff', 'mypy'], learning: [learning] });
        // Only the buildtool step and its option may name uv (the default it replaces).
        const doc = text(tree, 'TUTORIAL.md').replace(/\n### [^\n]*\n\n[^\n]*Poetry \(poetry\.lock\)[\s\S]*?(?=\n### )/, '');
        expect(doc, `${tool} ${learning}`).not.toMatch(/\buv\b/);
        const readme = text(tree, 'README.md').replace(/\n\| (Poetry|pip) \|[^\n]*/, '');
        expect(readme, `${tool} README`).not.toMatch(/\buv\b/);
      }
    }
    expect(text(gen({ buildtool: ['pip'], learning: ['tutorial-en'] }), 'TUTORIAL.md')).toContain(
      'pip, the package manager of the generated project, installs the exact package versions from pyproject.toml into the virtual environment .venv;',
    );
  });

  it('throws on two package managers and on a tool it does not know', () => {
    const poetry = resolved({ buildtool: ['poetry'] });
    const pip = resolved({ buildtool: ['pip'] }).options.find(({ option }) => option.step === 'buildtool')!;
    expect(() => pythonPackageManagerOf({ ...poetry, options: [...poetry.options, pip] })).toThrow(/Two package managers/);
    const unknown = poetry.options.map((o) => (o.option.step === 'buildtool' ? { ...o, variant: { ...o.variant, packageManager: 'pdm@2.0.0' } } : o));
    expect(() => pythonPackageManagerOf({ ...poetry, options: unknown })).toThrow(/pdm@2\.0\.0/);
  });
});

describe('Python CI integration fixes (plan 9b, RI5, RI6, RI8, QI2)', () => {
  /** uv is the default: no buildtool option. */
  const tool = (buildtool: string): Record<string, string[]> => (buildtool === 'uv' ? {} : { buildtool: [buildtool] });
  const ciText = (ci: string, buildtool: string): string => text(gen({ ...tool(buildtool), vcs: [CI_FILES[ci]!.vcs], ci: [ci] }), CI_FILES[ci]!.file);

  it('RI5: the uv installer is downloaded to a file before it runs, so a failed download fails the step', () => {
    for (const ci of ['azure-pipelines', 'jenkins', 'teamcity']) {
      const content = ciText(ci, 'uv');
      expect(content, ci).not.toMatch(/install\.sh \|/);
      expect(content, ci).toMatch(/curl --proto '=https' --tlsv1\.2 -LsSf (--create-dirs )?-o \S+ https:\/\/astral\.sh\/uv\/[0-9.]+\/install\.sh/);
    }
    expect(ciText('azure-pipelines', 'uv')).toMatch(
      /- bash: \|\n {10}set -e\n {10}curl [^\n]*-o "\$\(Agent\.TempDirectory\)\/uv-install\.sh" https:[^\n]*\n {10}env UV_UNMANAGED_INSTALL="\$\(Agent\.ToolsDirectory\)\/uv-[0-9.]+" sh "\$\(Agent\.TempDirectory\)\/uv-install\.sh"\n/,
    );
    expect(ciText('jenkins', 'uv')).toMatch(/-o \.uv\/install\.sh https:[^\n]* && env UV_UNMANAGED_INSTALL="\$WORKSPACE\/\.uv\/bin" sh \.uv\/install\.sh'''/);
    expect(ciText('teamcity', 'uv')).toMatch(
      /-o \.uv\/install\.sh https:[^\n]* && env UV_UNMANAGED_INSTALL="%teamcity\.build\.checkoutDir%\/\.uv\/bin" sh \.uv\/install\.sh\n/,
    );
  });

  it('RI6: the agent note runs uvx through sudo by its full path (sudo has its own PATH)', () => {
    for (const ci of ['jenkins', 'teamcity']) {
      const content = ciText(ci, 'uv');
      expect(content, ci).toMatch(/`sudo "\$\(command -v uvx\)" --from playwright==[0-9.]+ playwright install-deps chromium`/);
      expect(content, ci).not.toContain('sudo uvx');
    }
  });

  it('RI8, QI2: a CI file that pins the Python version says to keep it in sync with .python-version', () => {
    const pinned = ['gitlab-ci', 'circleci', 'bitbucket-pipelines'];
    for (const ci of pinned) {
      expect(ciText(ci, 'uv').split('\n')[0], ci).toMatch(/ghcr\.io\/astral-sh\/uv \(uv [0-9.]+, Python 3\.14: keep it in sync with \.python-version\)\.$/);
      expect(ciText(ci, 'poetry').split('\n')[0], ci).toMatch(
        /the official Docker image `python:3\.14-trixie` \(Python 3\.14: keep it in sync with \.python-version\) with Poetry 2\.5\.3\.$/,
      );
      expect(ciText(ci, 'pip').split('\n')[0], ci).toMatch(
        /the official Docker image `python:3\.14-trixie` \(Python 3\.14: keep it in sync with \.python-version\) with pip [0-9.]+\.$/,
      );
    }
    expect(ciText('azure-pipelines', 'uv').split('\n')[0]).toMatch(/ and Python 3\.14 \(\.python-version\)\.$/);
    for (const buildtool of ['poetry', 'pip']) {
      const azure = ciText('azure-pipelines', buildtool);
      expect(azure.split('\n')[0], buildtool).toMatch(/ and Python 3\.14 \(keep it in sync with \.python-version\)\.$/);
      expect(azure, buildtool).toContain('      # Python 3.14 (keep it in sync with .python-version)');
      for (const ci of [...pinned, 'azure-pipelines', 'jenkins', 'teamcity']) {
        expect(ciText(ci, buildtool), `${ci} ${buildtool}`).not.toMatch(/Python 3\.14 of \.python-version/);
      }
    }
  });

  it('QI1: the CI option texts name the chosen browsers, Chromium only as the default', () => {
    const ci = catalog.options.filter((o) => o.step === 'ci');
    expect(ci).toHaveLength(7);
    for (const option of ci) {
      expect(option.summary.en.replace(/\s+/g, ' '), option.id).toContain("the chosen browsers (Playwright's Chromium by default)");
      expect(option.summary.uk.replace(/\s+/g, ' '), option.id).toContain('обрані браузери (типово Chromium від Playwright)');
    }
  });
  it('RI8: README lists the CI files that pin the Python version', () => {
    const readme = (buildtool: string, ci: string[], vcs: string): string => text(gen({ ...tool(buildtool), vcs: [vcs], ci }), 'README.md');
    const sentence = (files: string): string => `\nPython 3.14 is also written in ${files}: change it there too when you change \`.python-version\`.\n`;
    expect(readme('uv', ['github-actions'], 'github')).not.toContain('is also written in');
    expect(readme('poetry', ['github-actions'], 'github')).not.toContain('is also written in');
    expect(readme('uv', ['gitlab-ci'], 'gitlab')).toContain(sentence('`.gitlab-ci.yml`'));
    expect(readme('uv', ['jenkins', 'teamcity'], 'github')).not.toContain('is also written in');
    expect(readme('pip', ['jenkins', 'teamcity', 'circleci'], 'github')).toContain(sentence('`.circleci/config.yml`, `Jenkinsfile` and `.teamcity/settings.kts`'));
    expect(readme('poetry', ['azure-pipelines'], 'azure-repos')).toContain(sentence('`azure-pipelines.yml`'));
    expect(readme('poetry', ['github-actions'], 'github')).toContain('- installs Python 3.14 and Poetry 2.5.3;');
  });
});
describe('requires-python of Poetry projects (plan 9b, item 16)', () => {
  // Poetry's solver checks every Python the project allows: with ">=3.14" it rejects a package whose Requires-Python
  // is "<4" (polyfactory, cyclonedx-python-lib of pip-audit), so a Poetry project caps it below 4.
  for (const [buildtool, expected] of [
    ['uv', 'requires-python = ">=3.14"\n'],
    ['poetry', 'requires-python = ">=3.14,<4"\n'],
    ['pip', 'requires-python = ">=3.14"\n'],
  ] as const) {
    it(`${buildtool}: ${expected.trim()} in the root and in every module pyproject.toml`, () => {
      const choices: Record<string, string[]> = buildtool === 'uv' ? {} : { buildtool: [buildtool] };
      for (const structure of ['single', 'multi'] as const) {
        const tree = generate(resolve(catalog, { ...selection(choices), structure }), TEMPLATES, META);
        const pyprojects = [...tree.keys()].filter((p) => p === 'pyproject.toml' || p.endsWith('/pyproject.toml'));
        expect(pyprojects.length, structure).toBe(structure === 'multi' ? 7 : 1);
        for (const path of pyprojects) {
          const lines = text(tree, path).split('\n').filter((l) => l.startsWith('requires-python'));
          expect(lines, `${structure} ${path}`).toEqual([expected.trim()]);
        }
      }
    });
  }
});