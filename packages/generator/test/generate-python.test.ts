import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSelectionDocument, resolve } from '@fb/engine';
import type { ResolvedProject, Selection } from '@fb/engine';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import { generatePython, learnEntry } from '../src/python/generate-py.ts';
import {
  importNamesOf,
  pep440VersionOf,
  pinnedRequirement,
  pythonDependencies,
  pythonDistributionsOf,
  pythonPackageOf,
  pythonProjectNameOf,
  pythonVersionOf,
  tomlString,
  uvVersionOf,
} from '../src/python/pyproject.ts';
import { toZip } from '../src/zip.ts';
import { PYTHON_ALL, PYTHON_CATALOG, PYTHON_DEFAULTS } from './fixtures/python-catalog.ts';

// Plan 9a, stream C: the Python generator, pyproject.toml and the core templates.

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));
const META = { generatorVersion: '0.1.0' };

const withChoices = (choices: Record<string, string[]>, project: Partial<Selection['project']> = {}): Selection => ({
  ...PYTHON_DEFAULTS,
  project: { ...PYTHON_DEFAULTS.project, ...project },
  choices: { ...PYTHON_DEFAULTS.choices, ...choices },
});
const resolvePy = (selection: Selection): ResolvedProject => resolve(PYTHON_CATALOG, selection);
const gen = (selection: Selection): FileTree => generate(resolvePy(selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
/** The `[dependency-groups] dev` entries of a generated pyproject.toml. */
const devGroup = (pyproject: string): string[] =>
  [.../^dev = \[\n([\s\S]*?)^\]/m.exec(pyproject)![1]!.matchAll(/^ {4}"([^"]+)",$/gm)].map((m) => m[1]!);

describe('generatePython (plan 9a)', () => {
  it('generates the file list of the defaults', () => {
    const tree = gen(PYTHON_DEFAULTS);
    expect([...tree.keys()]).toEqual([
      '.editorconfig',
      '.env.example',
      '.env.dev',
      '.env.stage',
      '.gitattributes',
      '.gitignore',
      '.python-version',
      'README.md',
      'demo_sut/__init__.py',
      'demo_sut/index.html',
      'demo_sut/login.html',
      'demo_sut/server.py',
      'framework-builder.json',
      'init-git.ps1',
      'init-git.sh',
      'pyproject.toml',
      'src/py_defaults/__init__.py',
      'src/py_defaults/api/__init__.py',
      'src/py_defaults/api/api_client.py',
      'src/py_defaults/api/paths.py',
      'src/py_defaults/api/users_api.py',
      'src/py_defaults/config/__init__.py',
      'src/py_defaults/config/env.py',
      'src/py_defaults/pages/__init__.py',
      'src/py_defaults/pages/base_page.py',
      'src/py_defaults/pages/components/__init__.py',
      'src/py_defaults/pages/components/login_form.py',
      'src/py_defaults/pages/home_page.py',
      'src/py_defaults/pages/login_page.py',
      'src/py_defaults/py.typed',
      'tests/__init__.py',
      'tests/api/__init__.py',
      'tests/api/test_users.py',
      'tests/conftest.py',
      'tests/e2e/__init__.py',
      'tests/e2e/test_new_user.py',
      'tests/test_config.py',
      'tests/web/__init__.py',
      'tests/web/test_login.py',
      '.github/CODEOWNERS',
      '.github/pull_request_template.md',
      '.github/workflows/tests.yml',
    ]);
    expect(tree.get('init-git.sh')?.mode).toBe(0o755);
    expect(tree.get('README.md')?.mode).toBeUndefined();
    expect(text(tree, '.python-version')).toBe('3.14\n');
    for (const selection of [PYTHON_DEFAULTS, PYTHON_ALL]) {
      for (const [path, file] of gen(selection)) {
        const content = String(file.content);
        expect(content, path).not.toMatch(/\r|(?<!\$)\{\{|\?\?\?/);
        expect(content.charCodeAt(0), path).not.toBe(0xfeff);
      }
    }
  });

  it('pyproject.toml pins the dev group sorted, keeps uv from packaging the project and configures pytest', () => {
    const pyproject = text(gen(PYTHON_DEFAULTS), 'pyproject.toml');
    expect(pyproject).toContain('name = "py-defaults"\nversion = "0.1.0.dev0"\n');
    expect(pyproject).toContain('requires-python = ">=3.14"\ndependencies = []\n');
    expect(devGroup(pyproject)).toEqual(['playwright==1.66.0', 'pytest==9.2.0', 'pytest-playwright==0.10.0', 'python-dotenv==1.2.4']);
    expect(pyproject).toContain('[tool.uv]\npackage = false\n');
    expect(pyproject).toContain('pythonpath = ["src"]\ntestpaths = ["tests"]\n');
    expect(pyproject).toContain('"--strict-markers",\n    # pytest-playwright');
    expect(pyproject).toContain('"--output=test-results/playwright",\n    "--tracing=retain-on-failure",');
    // R-P12/R-P20: GitHub Actions is a default, so the JUnit results are on; without a CI they are off.
    expect(pyproject).toContain('"--junitxml=test-results/junit.xml",');
    expect(pyproject).not.toMatch(/--html|alluredir|\[tool\.ruff|\[tool\.mypy/);
    expect(text(gen(withChoices({ ci: [] })), 'pyproject.toml')).not.toContain('junitxml');
  });

  it('pyproject.toml adds the report options, ruff and mypy only when they are chosen', () => {
    const pyproject = text(gen(PYTHON_ALL), 'pyproject.toml');
    expect(pyproject).toContain('requires-python = ">=3.12"');
    const dev = devGroup(pyproject);
    const names = dev.map((d) => d.split('==')[0]!);
    expect(names).toEqual([...names].sort());
    expect(dev).toEqual(
      expect.arrayContaining(['allure-pytest==2.16.2', 'mypy==2.4.1', 'pytest-html==4.2.0', 'requests==2.34.2', 'ruff==0.17.7']),
    );
    expect(dev.filter((d) => d.startsWith('types-requests'))).toEqual([]);
    for (const opt of ['--junitxml=test-results/junit.xml', '--html=reports/report.html', '--self-contained-html', '--alluredir=allure-results']) {
      expect(pyproject).toContain(`"${opt}",`);
    }
    expect(pyproject).toContain('[tool.ruff]\ntarget-version = "py312"\nline-length = 120\nsrc = [".", "src"]\n');
    expect(pyproject).toContain('select = ["E", "F", "I", "B", "UP", "PT"]');
    expect(pyproject).toContain('[tool.mypy]\npython_version = "3.12"\nstrict = true\nmypy_path = "src"\nfiles = ["src", "tests", "demo_sut"]\n');
  });

  it('R-P18: an API-only project (web cleared) gets the Playwright pins once, the request context and no browser pieces', () => {
    const tree = gen(withChoices({ web: [] }));
    const paths = [...tree.keys()];
    expect(paths.filter((p) => p.includes('/pages/') || p.startsWith('tests/web') || p.startsWith('tests/e2e'))).toEqual([]);
    expect(paths).toEqual(expect.arrayContaining(['src/py_defaults/api/users_api.py', 'tests/api/test_users.py']));
    const pyproject = text(tree, 'pyproject.toml');
    expect(devGroup(pyproject)).toEqual(['playwright==1.66.0', 'pytest==9.2.0', 'pytest-playwright==0.10.0', 'python-dotenv==1.2.4']);
    expect(pyproject).toContain('"--output=test-results/playwright",');
    expect(pyproject).not.toContain('--tracing');
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain('def api_request(playwright: Playwright, api_base_url: str)');
    expect(conftest).not.toContain('browser_type_launch_args');
  });

  it('names the import package after the artifactId and suffixes a Python keyword', () => {
    expect(pythonPackageOf('py-defaults')).toBe('py_defaults');
    expect(pythonPackageOf('match')).toBe('match_pkg');
    expect(pythonPackageOf('class')).toBe('class_pkg');
    expect(pythonPackageOf('matcher')).toBe('matcher');
    const tree = gen(withChoices({}, { artifactId: 'match' }));
    const paths = [...tree.keys()];
    expect(paths).toContain('src/match_pkg/config/env.py');
    expect(paths.filter((p) => p.startsWith('src/match/'))).toEqual([]);
    expect(text(tree, 'tests/web/test_login.py')).toContain('from match_pkg.pages.login_page import LoginPage');
    expect(text(tree, 'pyproject.toml')).toContain('name = "match"');
  });

  it('R-P21: suffixes a project folder, a stdlib module or an import name of a dependency, and renames a project named like a dependency', () => {
    const distributions = pythonDistributionsOf(resolvePy(PYTHON_ALL));
    expect(distributions).toEqual(expect.arrayContaining(['allure-python-commons', 'playwright', 'pytest-playwright', 'python-dotenv', 'rpds-py']));
    expect(importNamesOf('python-dotenv')).toEqual(['dotenv']);
    expect(importNamesOf('pytest-playwright')).toEqual(['pytest_playwright']);
    expect(importNamesOf('types-jsonschema')).toEqual([]);
    for (const [artifactId, pkg] of [
      ['demo-sut', 'demo_sut_pkg'],
      ['tests', 'tests_pkg'],
      ['src', 'src_pkg'],
      ['conftest', 'conftest_pkg'],
      ['logging', 'logging_pkg'],
      ['playwright', 'playwright_pkg'],
      ['pytest-playwright', 'pytest_playwright_pkg'],
      ['dotenv', 'dotenv_pkg'],
      ['allure', 'allure_pkg'],
      ['packaging', 'packaging_pkg'],
      ['python-dotenv', 'python_dotenv'],
      ['demo', 'demo'],
    ]) {
      expect(pythonPackageOf(artifactId!, distributions), artifactId).toBe(pkg);
    }
    // Import names of a dependency only count when it is selected.
    expect(pythonPackageOf('dotenv', pythonDistributionsOf(resolvePy(withChoices({ config: [] }))))).toBe('dotenv');
    expect(pythonProjectNameOf('playwright', distributions)).toBe('playwright-tests');
    expect(pythonProjectNameOf('pytest-playwright', distributions)).toBe('pytest-playwright-tests');
    expect(pythonProjectNameOf('python-dotenv', distributions)).toBe('python-dotenv-tests');
    expect(pythonProjectNameOf('dotenv', distributions)).toBe('dotenv');
    expect(pythonProjectNameOf('demo-sut', distributions)).toBe('demo-sut');

    const tree = gen(withChoices({}, { artifactId: 'playwright' }));
    expect(text(tree, 'pyproject.toml')).toContain('name = "playwright-tests"\n');
    expect(text(tree, 'tests/web/test_login.py')).toContain('from playwright_pkg.pages.login_page import LoginPage');
    expect([...tree.keys()].filter((p) => p.startsWith('src/playwright/'))).toEqual([]);
  });

  it('sorts the first-party imports of conftest.py as ruff does (I001)', () => {
    const imports = (artifactId: string): string[] =>
      text(gen(withChoices({}, { artifactId })), 'tests/conftest.py')
        .split('\n')
        .filter((line) => /^from (demo_sut|[a-z_]+\.config)\b/.test(line))
        .map((line) => line.split(' ')[1]!);
    expect(imports('apimin')).toEqual(['apimin.config.env', 'demo_sut.server']);
    expect(imports('demo')).toEqual(['demo.config.env', 'demo_sut.server']);
    expect(imports('demo-sut')).toEqual(['demo_sut.server', 'demo_sut_pkg.config.env']);
    expect(imports('shop')).toEqual(['demo_sut.server', 'shop.config.env']);
  });

  it('without example tests writes no demo app, page examples or tests, and turns "no tests" into success', () => {
    const tree = gen(withChoices({}, { includeExamples: false }));
    const paths = [...tree.keys()];
    expect(paths.filter((p) => p.startsWith('demo_sut/') || (p.startsWith('tests/') && !/\/(conftest|__init__)\.py$/.test(p)))).toEqual([]);
    expect(paths).toEqual(expect.arrayContaining(['src/py_defaults/config/env.py', 'src/py_defaults/pages/base_page.py', 'src/py_defaults/api/api_client.py']));
    expect(paths).not.toContain('src/py_defaults/pages/login_page.py');
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain('def pytest_sessionfinish(');
    expect(conftest).not.toContain('demo_sut');
    expect(text(gen(PYTHON_DEFAULTS), 'tests/conftest.py')).not.toContain('pytest_sessionfinish');
    const all = gen({ ...PYTHON_ALL, project: { ...PYTHON_ALL.project, includeExamples: false } });
    expect(text(all, 'pyproject.toml')).toContain('files = ["src", "tests"]\n');
  });

  it('Settings keeps the password out of repr() and ==, and the example tests check it', () => {
    for (const selection of [PYTHON_DEFAULTS, PYTHON_ALL, withChoices({ web: [] }, { includeExamples: false })]) {
      const tree = gen(selection);
      const env = text(tree, [...tree.keys()].find((path) => path.endsWith('/config/env.py'))!);
      expect(env).toContain('from dataclasses import dataclass, field\n');
      expect(env).toContain('    password: str = field(repr=False, compare=False)\n');
      expect(env.match(/^ {4}\w+: .*$/gm)!.filter((line) => /password|secret|token|key/i.test(line))).toEqual([
        '    password: str = field(repr=False, compare=False)',
      ]);
    }
    expect(text(gen(PYTHON_DEFAULTS), 'tests/test_config.py')).toContain('def test_settings_never_show_the_password() -> None:\n');
    expect(text(gen(PYTHON_DEFAULTS), 'README.md')).toContain('`dataclasses.asdict()`, `astuple()`, `vars()` and `__dict__` still contain it');
  });

  it('writes one .env file per environment only with python-dotenv', () => {
    const tree = gen(PYTHON_DEFAULTS);
    expect(text(tree, '.env.stage')).toContain('ENV=stage');
    expect(text(tree, 'src/py_defaults/config/env.py')).toContain('dotenv');
    const plain = gen(withChoices({ config: [] }));
    expect([...plain.keys()].filter((p) => p.startsWith('.env'))).toEqual(['.env.example']);
    expect(text(plain, 'src/py_defaults/config/env.py')).not.toContain('dotenv');
    expect(devGroup(text(plain, 'pyproject.toml'))).not.toContain('python-dotenv==1.2.4');
  });

  it('framework-builder.json records the language and the canonical selection', () => {
    const stamp = JSON.parse(text(gen(PYTHON_DEFAULTS), 'framework-builder.json')) as Record<string, unknown>;
    expect(Object.keys(stamp)).toEqual(['generatorVersion', 'catalogVersion', 'language', 'selection']);
    expect(stamp['language']).toBe('python');
    expect(Object.keys(stamp['selection'] as object)).toEqual(['language', 'project', 'structure', 'choices']);
    const parsed = parseSelectionDocument(text(gen(PYTHON_DEFAULTS), 'framework-builder.json'));
    expect(parsed.ok && parsed.selection.language).toBe('python');
  });

  it('is deterministic: the same files and the same ZIP bytes', async () => {
    const a = gen(PYTHON_ALL);
    const b = generatePython(resolvePy(structuredClone(PYTHON_ALL)), TEMPLATES, META);
    expect([...b.keys()]).toEqual([...a.keys()]);
    for (const path of a.keys()) expect(text(b, path), path).toBe(text(a, path));
    expect(await toZip(b, 'demo')).toEqual(await toZip(a, 'demo'));
  });

  it('throws on a missing template folder and on two templates that produce one path', () => {
    const resolved = resolvePy(PYTHON_ALL);
    const missing: ResolvedProject = {
      ...resolved,
      options: resolved.options.map((o) => (o.option.id === 'faker' ? { ...o, option: { ...o.option, templates: ['no-such'] } } : o)),
    };
    expect(() => generatePython(missing, TEMPLATES, META)).toThrow('Template folder "no-such" required by option "faker"');
    const sneaky = {
      list: (folder: string) => (folder === 'faker' ? [...TEMPLATES.list(folder), 'faker/README.md'] : TEMPLATES.list(folder)),
      read: (path: string) => (path === 'faker/README.md' ? 'twice' : TEMPLATES.read(path)),
    };
    expect(() => generatePython(resolved, sneaky, META)).toThrow('Two templates produce "README.md" (the second is "faker/README.md").');
  });

  it('renders the project name and description on one line, so no control character ends a comment', () => {
    const name = "Shop\nnode { sh 'x' }\n//";
    for (const ci of ['jenkins', 'teamcity', 'github-actions', 'gitlab-ci']) {
      const resolved = resolvePy(withChoices({ ci: [ci], vcs: [ci === 'gitlab-ci' ? 'gitlab' : 'github'], learning: ['tutorial-en'] }));
      const tree = generatePython(
        { ...resolved, project: { ...resolved.project, name, description: 'One\r\n\u2028two\u0085\u0000three\u007f' } },
        TEMPLATES,
        META,
      );
      for (const path of tree.keys()) {
        expect(text(tree, path), `${ci}: ${path}`).not.toMatch(/^\s*node \{ sh 'x' \}/m);
        expect(text(tree, path), `${ci}: ${path}`).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f\u0085\u2028\u2029]/);
      }
      expect(text(tree, 'README.md')).toContain("# Shop node { sh 'x' } //\n\nOne two three \n");
    }
    // The engine rejects these names (validateProject), so the generator's own defence is checked past resolve().
    const jenkins = resolvePy(withChoices({ ci: ['jenkins'] }));
    const tree = generatePython(
      {
        ...jenkins,
        project: { ...jenkins.project, name },
        selection: { ...jenkins.selection, project: { ...jenkins.selection.project, name } },
      },
      TEMPLATES,
      META,
    );
    expect(text(tree, 'Jenkinsfile').split('\n')[0]).toBe("// Jenkins declarative pipeline for Shop node { sh 'x' } // (Linux agents).");
    expect(JSON.parse(text(tree, 'framework-builder.json')).selection.project.name).toBe(name);
  });

  it("reserves the environment name 'example' with python-dotenv (.env.example)", () => {
    const environments = ['dev', 'example'];
    expect(() => gen(withChoices({}, { environments }))).toThrow('Invalid selection: PROJECT_INVALID(project)');
    expect(text(gen(withChoices({ config: [] }, { environments })), 'src/py_defaults/config/env.py')).toContain(
      'ENVIRONMENTS: Final = ("dev", "example")',
    );
  });

  it("reserves the environment name 'example' for an option flagged envFiles, not for the id python-dotenv", () => {
    const resolved = resolvePy(withChoices({}));
    const renamed: ResolvedProject = {
      ...resolved,
      project: { ...resolved.project, environments: ['dev', 'example'] },
      options: resolved.options.map((o) => (o.option.id === 'python-dotenv' ? { ...o, option: { ...o.option, id: 'env-files' } } : o)),
    };
    expect(() => generatePython(renamed, TEMPLATES, META)).toThrow("Environment name 'example' is reserved");
  });
});

describe('pyproject helpers (plan 9a)', () => {
  const resolved = resolvePy(PYTHON_ALL);
  const withPackages = (id: string, packages: { name: string; version: string; dev?: boolean; extras?: string[] }[]): ResolvedProject => ({
    ...resolved,
    options: resolved.options.map((o) => (o.option.id === id ? { ...o, variant: { ...o.variant, packages } } : o)),
  });

  it('reads the Python version of the build option and the uv version of its package manager', () => {
    expect(pythonVersionOf(resolved)).toBe('3.12');
    expect(uvVersionOf(resolved)).toBe('0.13.15');
    const bad = {
      ...resolved,
      options: resolved.options.map((o) => (o.option.step === 'build' ? { ...o, variant: { ...o.variant, version: '3.12.1' } } : o)),
    };
    expect(() => pythonVersionOf(bad)).toThrow('not a Python version');
    const noUv = {
      ...resolved,
      options: resolved.options.map((o) => (o.option.step === 'build' ? { ...o, variant: { ...o.variant, packageManager: 'npm@11.0.0' } } : o)),
    };
    expect(() => uvVersionOf(noUv)).toThrow('not uv');
  });

  it('dedups identical pins, keeps a runtime package out of the dev group and throws on two versions of a package', () => {
    const runtime = pythonDependencies(withPackages('faker', [{ name: 'Faker', version: '40.69.0' }]));
    expect(runtime.main).toEqual(['Faker==40.69.0']);
    expect(runtime.dev).not.toContain('faker==40.69.0');
    expect(pythonDependencies(resolved).dev.filter((d) => d.startsWith('playwright=='))).toEqual(['playwright==1.66.0']);
    const clash = withPackages('loguru', [{ name: 'Playwright', version: '1.65.0', dev: true }]);
    expect(() => pythonDependencies(clash)).toThrow('PyPI package "Playwright" has two versions');
    // Only the dev group is installed (plan 9b): the generator refuses a runtime package.
    expect(() => generatePython(withPackages('faker', [{ name: 'Faker', version: '40.69.0' }]), TEMPLATES, META)).toThrow(
      'PyPI package Faker==40.69.0 has no dev: true',
    );
  });

  it('plan 9d: writes the extras of a package, the union over the options, and follows what the extras require', () => {
    const base = withPackages('faker', [{ name: 'testcontainers', version: '4.15.0', dev: true, extras: ['redis'] }]);
    const both: ResolvedProject = {
      ...base,
      options: base.options.map((o) =>
        o.option.id === 'loguru'
          ? { ...o, variant: { ...o.variant, packages: [...(o.variant.packages ?? []), { name: 'Testcontainers', version: '4.15.0', dev: true, extras: ['mongodb', 'redis'] }] } }
          : o,
      ),
    };
    expect(pythonDependencies(both).dev).toContain('testcontainers[mongodb,redis]==4.15.0');
    expect(pythonDependencies(base).dev).toContain('testcontainers[redis]==4.15.0');
    expect(pinnedRequirement('testcontainers', '4.15.0', ['redis', 'mongodb'])).toBe('testcontainers[mongodb,redis]==4.15.0');
    expect(pinnedRequirement('pytest', '9.0.2')).toBe('pytest==9.0.2');
    expect(pythonDistributionsOf(both)).toEqual(expect.arrayContaining(['testcontainers', 'docker', 'pymongo', 'dnspython', 'redis']));
    expect(pythonDistributionsOf(base)).not.toContain('pymongo');
    const binary = withPackages('faker', [{ name: 'psycopg', version: '3.3.10', dev: true, extras: ['binary'] }]);
    expect(pythonDistributionsOf(binary)).toEqual(expect.arrayContaining(['psycopg', 'psycopg-binary']));
    expect(() => pythonDistributionsOf(withPackages('faker', [{ name: 'psycopg', version: '3.3.10', extras: ['pool'] }]))).toThrow(
      'PyPI package "psycopg" has the extra "pool", which the generator does not know.',
    );
  });

  it('turns the project version into PEP 440', () => {
    expect(pep440VersionOf('1.2.3')).toBe('1.2.3');
    expect(pep440VersionOf('0.1.0-SNAPSHOT')).toBe('0.1.0.dev0');
    expect(pep440VersionOf('1.0.0-alpha.1')).toBe('1.0.0a1');
    expect(pep440VersionOf('1.0.0-beta.2')).toBe('1.0.0b2');
    expect(pep440VersionOf('1.0.0-rc.1')).toBe('1.0.0rc1');
    expect(pep440VersionOf('1.0.0-dev.3+Build-5')).toBe('1.0.0.dev3+build.5');
    expect(pep440VersionOf('01.002.0-rc.007')).toBe('1.2.0rc7');
    expect(pep440VersionOf('1.0.0-rc.123456789012345678901234567890')).toBe('1.0.0rc123456789012345678901234567890');
    expect(pep440VersionOf('1.0.0+a-')).toBe('1.0.0+a');
    expect(pep440VersionOf('1.0.0+a--b')).toBe('1.0.0+a.b');
    expect(pep440VersionOf('1.0.0+.a..007.')).toBe('1.0.0+a.7');
    expect(pep440VersionOf('1.0.0+-')).toBe('1.0.0');
    expect(() => pep440VersionOf('1.0')).toThrow('not a semantic version');
  });

  it('drops trailing hyphens of the project name', () => {
    const distributions = pythonDistributionsOf(resolved);
    expect(pythonProjectNameOf('qa-')).toBe('qa');
    expect(pythonProjectNameOf('qa--')).toBe('qa');
    expect(pythonProjectNameOf('qa-tools')).toBe('qa-tools');
    expect(pythonProjectNameOf('playwright-', distributions)).toBe('playwright-tests');
    expect(text(gen(withChoices({}, { artifactId: 'qa-' })), 'pyproject.toml')).toContain('name = "qa"\n');
  });

  it('writes TOML strings of Unicode scalar values only', () => {
    expect(tomlString('a\ud800b')).toBe('"a\ufffdb"');
    expect(tomlString('\udc00')).toBe('"\ufffd"');
    expect(tomlString('ok \u{1f600}')).toBe('"ok \u{1f600}"');
    expect(tomlString('q"\\\n\x7f')).toBe('"q\\"\\\\\\n\\u007F"');
  });

  it('TUTORIAL.md names each option and its version once and aligns the package in the file tree', () => {
    expect(learnEntry('pytest', '9.2.0', 'pytest 9.2.0: tests under tests/.')).toEqual(['pytest 9.2.0', 'tests under tests/.']);
    expect(learnEntry('Python 3.12', '3.12', 'Python 3.12: the interpreter.')).toEqual(['Python 3.12', 'the interpreter.']);
    expect(learnEntry('Ruff', '0.17.7', 'Ruff: lint.')).toEqual(['Ruff 0.17.7', 'lint.']);
    expect(learnEntry('Requests', '2.34.2', 'Requests 2.34.2 as a client.')).toEqual(['Requests', 'Requests 2.34.2 as a client.']);
    expect(learnEntry('GitHub', 'n/a', 'GitHub: hosting.')).toEqual(['GitHub', 'hosting.']);
    for (const learning of ['tutorial-en', 'tutorial-uk']) {
      const tutorial = text(gen(withChoices({ learning: [learning] })), 'TUTORIAL.md');
      const column = (line: string): number => line.slice(4).search(/ \S/) + 5;
      const tree = tutorial.split('\n').filter((line) => /^[├└]── /.test(line));
      expect(tree.find((line) => line.startsWith('├── src/py_defaults/ '))).toBeDefined();
      expect(new Set(tree.map(column)), learning).toEqual(new Set([column(tree[0]!)]));
    }
  });
});
