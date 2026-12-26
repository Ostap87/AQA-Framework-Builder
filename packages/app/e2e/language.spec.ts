import lzString from 'lz-string';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  buildButton,
  cliZip,
  CS_STEP_TITLES,
  download,
  downloadBytes,
  exportSelection,
  navButton,
  nextButton,
  openApp,
  PY_STEP_TITLES,
  STEP_TITLES,
  stepHeading,
  stepNav,
  TS_STEP_TITLES,
  zipTexts,
  languageButton,
  switchTo,
} from './helpers.ts';

// lz-string is CommonJS: Node (the test runner) gives it as the default export only.
const { compressToEncodedURIComponent } = lzString;

/** The programming-language picker in the header (plan 7a). */
const picker = (page: Page) => page.getByRole('group', { name: 'Programming language' });

/** A Java selection as every version before plan 7a wrote it: no `language` key. */
const OLD_JAVA_SELECTION = {
  project: {
    name: 'Old Java Link',
    artifactId: 'old-java-link',
    groupId: 'com.example',
    basePackage: 'com.example.oldjavalink',
    version: '0.1.0-SNAPSHOT',
    description: 'Shared before plan 7a',
    environments: ['dev', 'stage'],
    includeExamples: true,
  },
  structure: 'single',
  choices: { build: ['java-21'], runner: ['junit6'] },
};

async function expectSteps(page: Page, titles: readonly string[]): Promise<void> {
  await expect(stepNav(page).locator('ol > li .step-title')).toHaveText([...titles, 'Project']);
}

test('TypeScript: pick the language, step through with the defaults (Allure, ESLint, GitHub Actions), and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
  // The defaults are unchanged, so the switch needs no confirmation.
  await switchTo(page, 'TypeScript');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expectSteps(page, TS_STEP_TITLES);
  await expect(stepHeading(page)).toHaveText(TS_STEP_TITLES[0]!);
  // Plan 7i1a: the TypeScript starters, not the Java ones.
  await expect(page.getByRole('region', { name: 'Start from a preset' }).getByRole('button')).toHaveText([
    'Web UI + API',
    'API only',
    'Minimal',
    'API + database',
    'Hardware QAT',
    'API and protocols',
    'Web with non-functional checks',
    'Web with containers and infrastructure',
  ]);

  // Audit P1-4: Allure and ESLint are TypeScript defaults, so pressing Next keeps them chosen.
  const defaults: Record<string, RegExp> = {
    Reports: /^Allure Report \(allure-playwright\)/,
    'Code quality': /^ESLint \+ typescript-eslint/,
  };
  for (const title of TS_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    const option = defaults[title];
    if (option !== undefined) await expect(page.getByRole('checkbox', { name: option })).toBeChecked();
    // GitHub Actions is the CI default; it stays chosen.
    if (title === 'CI/CD') await expect(page.getByRole('checkbox', { name: /^GitHub Actions/ })).toBeChecked();
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  // Plan 7b2: single module (the first listed structure) is the TypeScript default.
  await expect(page.getByRole('group', { name: 'Project structure' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Single module' })).toBeChecked();
  await expect(page.locator('.file-tree')).toContainText('package.json');

  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const zip = await download(page, buildButton(page));
  expect(zip.suggestedFilename()).toBe('my-test-framework.zip');
  const uiBytes = await downloadBytes(zip);

  const pkg = JSON.parse(zipTexts(uiBytes, '/package.json')) as {
    name: string;
    scripts: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  expect(pkg.name).toBe('my-test-framework');
  expect(pkg.devDependencies['@playwright/test']).toBe('1.66.0');
  expect(pkg.devDependencies['allure-playwright']).toBeDefined();
  expect(pkg.devDependencies['eslint']).toBeDefined();
  expect(Object.keys(pkg.scripts)).toEqual(expect.arrayContaining(['lint', 'test:smoke']));
  const stamp = JSON.parse(zipTexts(uiBytes, '/framework-builder.json')) as { selection: { language?: string } };
  expect(stamp.selection.language).toBe('typescript');
  expect(zipTexts(uiBytes, '/.github/workflows/tests.yml')).toContain('npm run test:smoke');

  // The exported selection carries the language; the CLI builds the same bytes from it.
  const exported = await exportSelection(page);
  expect((exported.selection as { language?: string }).language).toBe('typescript');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('TypeScript (plan 7b): pnpm + Chromium and Firefox; the Project step has no Java fields, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  await expectSteps(page, TS_STEP_TITLES);
  const card = (name: RegExp) => page.locator('label.card-label', { hasText: name });
  const choose: Record<string, RegExp[]> = {
    'Package manager': [/^pnpm/],
    Browsers: [/^Chromium \/ Chrome/, /^Firefox \(Playwright\)/],
  };
  for (const title of TS_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    for (const option of choose[title] ?? []) {
      await card(option).click();
      await expect(card(option).locator('input')).toBeChecked();
    }
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  await expect(page.getByRole('textbox', { name: 'Artifact ID' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Group ID' })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Base package' })).toHaveCount(0);

  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const pkg = JSON.parse(zipTexts(uiBytes, '/package.json')) as { packageManager?: string };
  expect(pkg.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/);
  const config = zipTexts(uiBytes, '/playwright.config.ts');
  expect(config).toContain("name: 'chromium'");
  expect(config).toContain("name: 'firefox'");
  expect(zipTexts(uiBytes, '/.github/workflows/tests.yml')).toContain('pnpm');

  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('TypeScript (plan 7i1a): a starter sets every step, stays TypeScript, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  const starters = page.getByRole('region', { name: 'Start from a preset' });
  await starters.getByRole('button', { name: 'Use Hardware QAT' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: Hardware QAT');
  await expect(starters.locator('.starter.is-current')).toContainText('Hardware QAT');
  await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');

  await navButton(page, 'Web UI').click();
  await expect(page.getByRole('checkbox', { name: /Playwright/ })).not.toBeChecked();
  await navButton(page, 'Project').click();
  await expect(page.getByRole('radio', { name: 'Multi-module' })).toBeChecked();
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  expect(zipTexts(uiBytes, '/modbus.spec.ts')).toContain('Modbus TCP procedure');
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('TypeScript (plan 7i1b): a domain preset pre-selects its options, the README gets Domain notes, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  await page.getByRole('combobox', { name: 'Domain of the system under test' }).selectOption({ label: 'Medical / Healthcare' });
  await expect(page.getByRole('status').first()).toContainText(
    'Domain set: Medical / Healthcare. Pre-selected: FHIR (fhir-kit-client), axe-core for Playwright, ZAP (dynamic security scan), Dependency audit (package manager and OSV-Scanner).',
  );
  await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');
  await navButton(page, 'Project').click();
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const readme = zipTexts(uiBytes, '/README.md');
  expect(readme).toContain('## Domain notes: Medical / Healthcare');
  expect(readme).toContain('- TestRail (not selected): ');
  expect(zipTexts(uiBytes, '/package.json')).toContain('"fhir-kit-client"');
  const exported = await exportSelection(page);
  expect((exported.selection as { preset?: string }).preset).toBe('medical');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('TypeScript (plan 7b2): Multi-module with pnpm builds workspaces, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  await expectSteps(page, TS_STEP_TITLES);
  for (const title of TS_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    if (title === 'Package manager') {
      await page.locator('label.card-label', { hasText: /^pnpm/ }).click();
    }
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  await page.getByText('Multi-module', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Multi-module' })).toBeChecked();
  await expect(page.locator('.file-tree')).toContainText('pnpm-workspace.yaml');

  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  expect(zipTexts(uiBytes, '/pnpm-workspace.yaml')).toContain('framework/framework-core');
  const core = JSON.parse(zipTexts(uiBytes, '/framework/framework-core/package.json')) as { name: string };
  expect(core.name).toBe('@my-test-framework/framework-core');
  const ui = JSON.parse(zipTexts(uiBytes, '/tests/ui-tests/package.json')) as { dependencies: Record<string, string> };
  expect(ui.dependencies['@my-test-framework/framework-ui']).toBe('workspace:*');

  const exported = await exportSelection(page);
  expect((exported.selection as { structure?: string }).structure).toBe('multi');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('TypeScript (plan 7h): the Infrastructure step adds Docker and Keycloak, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  await expectSteps(page, TS_STEP_TITLES);
  expect(TS_STEP_TITLES.indexOf('Infrastructure')).toBe(TS_STEP_TITLES.indexOf('Tutorial') - 1);
  await navButton(page, 'Infrastructure').click();
  await expect(stepHeading(page)).toHaveText('Infrastructure');
  // An optional step: nothing is chosen by default.
  await expect(page.locator('label.card-label input:checked')).toHaveCount(0);
  const card = (name: RegExp) => page.locator('label.card-label', { hasText: name });
  for (const option of [/^Docker \(Dockerfile \+ Compose\)/, /^Keycloak/]) {
    await card(option).click();
    await expect(card(option).locator('input')).toBeChecked();
  }
  await navButton(page, 'Project').click();
  await expect(stepHeading(page)).toHaveText('Project');
  await expect(page.locator('.file-tree')).toContainText('Dockerfile');

  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const pkg = JSON.parse(zipTexts(uiBytes, '/package.json')) as {
    scripts: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  expect(zipTexts(uiBytes, '/Dockerfile')).toContain(`FROM mcr.microsoft.com/playwright:v${pkg.devDependencies['@playwright/test']}-noble`);
  expect(zipTexts(uiBytes, '/compose.yaml')).toContain('image: quay.io/keycloak/keycloak:');
  expect(zipTexts(uiBytes, '/infra/keycloak/aqa-realm.json')).toContain('"realm": "aqa"');
  expect(zipTexts(uiBytes, '/src/auth/authClient.ts')).toContain('export class AuthClient');
  expect(pkg.scripts['test:docker']).toContain('--grep @docker');
  expect(pkg.devDependencies['testcontainers']).toMatch(/^\d+\.\d+\.\d+$/);

  const exported = await exportSelection(page);
  const choices = (exported.selection as { choices: Record<string, string[]> }).choices;
  expect(choices['infrastructure']).toEqual(['docker', 'keycloak']);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('Python (plan 9a): pick the language, step through, and the ZIP has pyproject.toml with requires-python, as the CLI builds it', async ({ page }) => {
  expect(PY_STEP_TITLES).toContain('CI/CD');
  await openApp(page);
  // The defaults are unchanged, so the switch needs no confirmation.
  await switchTo(page, 'Python');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expectSteps(page, PY_STEP_TITLES);
  await expect(stepHeading(page)).toHaveText(PY_STEP_TITLES[0]!);
  // Plan 9i (N2): the Python starters, not the Java ones.
  await expect(page.getByRole('region', { name: 'Start from a preset' }).getByRole('button')).toHaveText([
    'Web UI + API',
    'API only',
    'Minimal',
    'API + database',
    'Hardware QAT',
    'API and protocols',
    'Web with non-functional checks',
    'Web with containers and infrastructure',
  ]);
  for (const title of PY_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    // R-P20: GitHub Actions is the CI default.
    if (title === 'CI/CD') await expect(page.getByRole('checkbox', { name: /^GitHub Actions/ })).toBeChecked();
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  // Plan 9b: Single module is the default, Multi-module is offered; no Maven fields.
  await expect(page.getByRole('radio', { name: 'Single module' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Multi-module' })).not.toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Group ID' })).toHaveCount(0);
  await expect(page.locator('.file-tree')).toContainText('pyproject.toml');

  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const zip = await download(page, buildButton(page));
  expect(zip.suggestedFilename()).toBe('my-test-framework.zip');
  const uiBytes = await downloadBytes(zip);
  // R-P3: the default build option is Python 3.14.
  expect(zipTexts(uiBytes, '/pyproject.toml')).toContain('requires-python = ">=3.14"');
  expect(zipTexts(uiBytes, '/.python-version').trim()).toBe('3.14');
  const stamp = JSON.parse(zipTexts(uiBytes, '/framework-builder.json')) as { selection: { language?: string } };
  expect(stamp.selection.language).toBe('python');

  const exported = await exportSelection(page);
  expect((exported.selection as { language?: string }).language).toBe('python');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('C# (plans 10a, 10b, 10c): pick the language, step through, and the ZIP has the .slnx, global.json and CPM, as the CLI builds it', async ({ page }) => {
  expect(CS_STEP_TITLES).toContain('CI/CD');
  await openApp(page);
  await switchTo(page, 'C#');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expectSteps(page, CS_STEP_TITLES);
  await expect(stepHeading(page)).toHaveText(CS_STEP_TITLES[0]!);
  await expect(page.getByRole('region', { name: 'Start from a preset' }).getByRole('button')).toHaveText([
    'Web UI + API',
    'Web UI + API, extended',
    'API only',
    'BDD with Reqnroll',
    'Minimal',
    'API + database',
    'Mobile + API',
    'Hardware QAT',
    'API and protocols',
    'Web with non-functional checks',
    'Web with containers and infrastructure',
  ]);
  for (const title of CS_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    if (title === 'CI/CD') await expect(page.getByRole('checkbox', { name: /^GitHub Actions/ })).toBeChecked();
    // Plan 10c: the API clients and the other protocols are offered, none of the protocols by default.
    if (title === 'API client') await expect(page.getByRole('checkbox', { name: /^HttpClient \(IHttpClientFactory\)/ })).not.toBeChecked();
    if (title === 'Other protocols') await expect(page.getByRole('checkbox', { name: /^gRPC \(Grpc\.Net\.Client\)/ })).not.toBeChecked();
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  // Plan 10b: single (default) or multi-project solution; no Maven fields.
  await expect(page.getByRole('radio', { name: 'Multi-module' })).not.toBeChecked();
  await expect(page.getByRole('textbox', { name: 'Group ID' })).toHaveCount(0);
  await expect(page.locator('.file-tree')).toContainText('MyTestFramework.slnx');

  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const zip = await download(page, buildButton(page));
  expect(zip.suggestedFilename()).toBe('my-test-framework.zip');
  const uiBytes = await downloadBytes(zip);
  expect(JSON.parse(zipTexts(uiBytes, '/global.json')) as unknown).toMatchObject({ sdk: { version: '10.0.100' }, test: { runner: 'VSTest' } });
  expect(zipTexts(uiBytes, '/Directory.Packages.props')).toContain('<PackageVersion Include="Microsoft.Playwright.NUnit"');
  const stamp = JSON.parse(zipTexts(uiBytes, '/framework-builder.json')) as { selection: { language?: string } };
  expect(stamp.selection.language).toBe('csharp');

  const exported = await exportSelection(page);
  expect((exported.selection as { language?: string }).language).toBe('csharp');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('Python (plan 9i): a starter sets every step, stays Python, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'Python');
  const starters = page.getByRole('region', { name: 'Start from a preset' });
  await starters.getByRole('button', { name: 'Use API only' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: API only');
  await expect(starters.locator('.starter.is-current')).toContainText('API only');
  await expect(languageButton(page, 'Python')).toHaveAttribute('aria-pressed', 'true');

  await navButton(page, 'Web UI').click();
  await expect(page.getByRole('checkbox', { name: /^Playwright browser tests/ })).not.toBeChecked();
  await navButton(page, 'API client').click();
  await expect(page.getByRole('checkbox', { name: /^Requests/ })).toBeChecked();
  await navButton(page, 'Project').click();
  await expect(page.getByRole('radio', { name: 'Multi-module' })).toBeChecked();
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  expect(zipTexts(uiBytes, '/pyproject.toml')).toContain('requests');
  const exported = await exportSelection(page);
  const choices = (exported.selection as { choices: Record<string, string[]> }).choices;
  expect([choices['api'], choices['assertions'], choices['web']]).toEqual([['requests'], ['pydantic'], []]);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('C# (plan 10i): a starter sets every step, stays C#, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'C#');
  const starters = page.getByRole('region', { name: 'Start from a preset' });
  await starters.getByRole('button', { name: 'Use API only' }).click();
  await expect(page.getByRole('status').first()).toContainText('The preset was applied: API only');
  await expect(starters.locator('.starter.is-current')).toContainText('API only');
  await expect(languageButton(page, 'C#')).toHaveAttribute('aria-pressed', 'true');

  await navButton(page, 'Project').click();
  await expect(page.getByRole('radio', { name: 'Multi-module' })).toBeChecked();
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const packages = zipTexts(uiBytes, '/Directory.Packages.props');
  expect(packages).toContain('<PackageVersion Include="RestSharp"');
  expect(packages).not.toContain('Microsoft.Playwright');
  const exported = await exportSelection(page);
  expect((exported.selection as { choices: Record<string, string[]> }).choices['web']).toEqual([]);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('C# (plan 10i): a domain preset pre-selects its options, the README gets Domain notes, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'C#');
  await page.getByRole('combobox', { name: 'Domain of the system under test' }).selectOption({ label: 'Medical / Healthcare' });
  await expect(page.getByRole('status').first()).toContainText('Domain set: Medical / Healthcare. Pre-selected: HL7 FHIR (Firely .NET SDK), axe-core for Playwright, ZAP baseline scan, NuGetAudit.');
  await expect(languageButton(page, 'C#')).toHaveAttribute('aria-pressed', 'true');
  await navButton(page, 'Project').click();
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  expect(zipTexts(uiBytes, '/README.md')).toContain('## Domain notes: Medical / Healthcare');
  expect(zipTexts(uiBytes, '/Directory.Packages.props')).toMatch(/<PackageVersion Include="Hl7\.Fhir\./);
  const exported = await exportSelection(page);
  expect((exported.selection as { preset?: string }).preset).toBe('medical');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('Python (plan 9i): a domain preset pre-selects its options, the README gets Domain notes, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'Python');
  await page.getByRole('combobox', { name: 'Domain of the system under test' }).selectOption({ label: 'Medical / Healthcare' });
  await expect(page.getByRole('status').first()).toContainText('Domain set: Medical / Healthcare. Pre-selected: FHIR (fhir.resources), axe-core for Playwright, ZAP (dynamic security scan), pip-audit (dependency audit).');
  await expect(languageButton(page, 'Python')).toHaveAttribute('aria-pressed', 'true');
  await navButton(page, 'Project').click();
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  expect(zipTexts(uiBytes, '/README.md')).toContain('## Domain notes: Medical / Healthcare');
  expect(zipTexts(uiBytes, '/pyproject.toml')).toMatch(/"fhir\.resources==/i);
  const exported = await exportSelection(page);
  expect((exported.selection as { preset?: string }).preset).toBe('medical');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('Python (plan 9b): Poetry, Edge and Firefox, pytest-xdist, Multi-module builds path dependencies, and the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'Python');
  await expectSteps(page, PY_STEP_TITLES);
  const card = (name: RegExp) => page.locator('label.card-label', { hasText: name });
  const choose: Record<string, RegExp[]> = {
    'Package manager': [/^Poetry/],
    Browsers: [/^Microsoft Edge/, /^Firefox \(Playwright\)/],
    'Test runner': [/^pytest-xdist/],
  };
  expect(Object.keys(choose).every((title) => PY_STEP_TITLES.includes(title))).toBe(true);
  for (const title of PY_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    for (const option of choose[title] ?? []) {
      await card(option).click();
      await expect(card(option).locator('input')).toBeChecked();
    }
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  await page.getByText('Multi-module', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Multi-module' })).toBeChecked();
  await expect(page.locator('.file-tree')).toContainText('poetry.toml');
  await expect(page.locator('.file-tree')).toContainText('framework-core');

  await expect(buildButton(page)).toHaveAttribute('aria-disabled', 'false');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const root = zipTexts(uiBytes, '/pyproject.toml');
  expect(root).toContain('package-mode = false');
  expect(root).toContain('develop = true');
  expect(root).toContain('pytest-xdist==');
  expect(zipTexts(uiBytes, '/framework/framework-core/pyproject.toml')).toContain('hatchling==');
  expect(zipTexts(uiBytes, '/tests/ui-tests/pyproject.toml')).toContain('"my-test-framework-framework-ui"');
  expect(zipTexts(uiBytes, '/.github/workflows/tests.yml')).toContain('poetry sync');
  const conftest = zipTexts(uiBytes, '/conftest.py');
  expect(conftest).toContain('msedge');
  expect(conftest).toContain('firefox');

  const exported = await exportSelection(page);
  const selection = exported.selection as { structure?: string; choices: Record<string, string[]> };
  expect(selection.structure).toBe('multi');
  expect(selection.choices['runner']).toContain('pytest-xdist');
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('switching a changed selection asks first; Stay keeps Java, Switch opens TypeScript, Java comes back unchanged', async ({ page }) => {
  await openApp(page);
  await stepNav(page).getByRole('button', { name: /^API client/ }).click();
  await page.locator('label.card-label', { hasText: /^Gson/ }).click();
  await expect(page.getByRole('checkbox', { name: /^Gson/ })).toBeChecked();

  await picker(page).getByText('TypeScript', { exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Switch to TypeScript?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Switch to TypeScript' })).toBeFocused();
  await dialog.getByRole('button', { name: 'Stay with Java' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
  await expectSteps(page, STEP_TITLES);

  // Keyboard: arrow keys change nothing; Tab moves to TypeScript, Enter chooses it, Enter confirms.
  await languageButton(page, 'Java').focus();
  await page.keyboard.press('ArrowRight');
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(languageButton(page, 'TypeScript')).toBeFocused();
  await expect(dialog).toHaveCount(0);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expectSteps(page, TS_STEP_TITLES);
  await expect(stepHeading(page)).toBeFocused();

  // Back to Java (TypeScript is at its defaults: no question); Gson is still chosen; a reload keeps Java.
  await picker(page).getByText('Java', { exact: true }).click();
  await expectSteps(page, STEP_TITLES);
  await stepNav(page).getByRole('button', { name: /^API client/ }).click();
  await expect(page.getByRole('checkbox', { name: /^Gson/ })).toBeChecked();
  await page.reload();
  await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('checkbox', { name: /^Gson/ })).toBeChecked();
});

test('an old Java share link (no language) still opens Java, on the Project step', async ({ page }) => {
  await page.goto(`./#cfg=${compressToEncodedURIComponent(JSON.stringify(OLD_JAVA_SELECTION))}`);
  await expect(stepHeading(page)).toHaveText('Project');
  await expectSteps(page, STEP_TITLES);
  await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Project name')).toHaveValue('Old Java Link');
  const notice = page.locator('.notice-region');
  await expect(notice).toContainText('The selection from the link was opened.');
  // Nothing was dropped: the old link is a valid Java selection.
  await expect(notice).not.toContainText('Skipped');
});

test('a TypeScript share link opens TypeScript; old stored Java progress (no language) opens Java with no notice', async ({ page }) => {
  // Progress saved by a version before plan 7a: the state key only, a selection without `language`.
  await page.addInitScript((selection) => {
    if (sessionStorage.getItem('seeded') === null) {
      localStorage.setItem('fb.state.v1', JSON.stringify({ selection, lang: 'en', stepIndex: 2, touched: {}, presetAdded: [] }));
      sessionStorage.setItem('seeded', '1');
    }
  }, OLD_JAVA_SELECTION);
  await page.goto('./');
  await expectSteps(page, STEP_TITLES);
  await expect(stepHeading(page)).toHaveText(STEP_TITLES[2]!);
  await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
  // No notice: nothing was dropped from the old state.
  await expect(page.locator('.notice-region')).toHaveText('');

  const tsSelection = { ...OLD_JAVA_SELECTION, language: 'typescript', choices: { build: ['node-22'] } };
  await page.goto(`./#cfg=${compressToEncodedURIComponent(JSON.stringify(tsSelection))}`);
  await expect(stepHeading(page)).toHaveText('Project');
  await expectSteps(page, TS_STEP_TITLES);
  await expect(languageButton(page, 'TypeScript')).toHaveAttribute('aria-pressed', 'true');
  // The Java state it replaced can be restored.
  await page.getByRole('button', { name: /^Bring back: 1\. / }).click();
  await expectSteps(page, STEP_TITLES);
  await expect(languageButton(page, 'Java')).toHaveAttribute('aria-pressed', 'true');
});

test('TypeScript (plan 7f2): the Non-functional testing step adds axe, k6 and the audit; the ZIP matches the CLI', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  await expectSteps(page, TS_STEP_TITLES);
  // The step comes after Reports and before Code quality: as in Java, right after Test management and before Patterns & architecture.
  const index = TS_STEP_TITLES.indexOf('Non-functional testing');
  expect(index).toBeGreaterThan(TS_STEP_TITLES.indexOf('Reports'));
  expect(index).toBeLessThan(TS_STEP_TITLES.indexOf('Code quality'));
  expect(TS_STEP_TITLES[index - 1]).toBe('Test management');
  expect(TS_STEP_TITLES[index + 1]).toBe('Patterns & architecture');
  const card = (name: RegExp) => page.locator('label.card-label', { hasText: name });
  const choose = [/^axe-core for Playwright/, /^Grafana k6/, /^Dependency audit/];
  for (const title of TS_STEP_TITLES.slice(1)) {
    await nextButton(page).click();
    await expect(stepHeading(page)).toHaveText(title);
    if (title !== 'Non-functional testing') continue;
    // Optional step: nothing is chosen by default.
    await expect(page.locator('label.card-label input:checked')).toHaveCount(0);
    for (const option of choose) {
      await card(option).click();
      await expect(card(option).locator('input')).toBeChecked();
    }
  }
  await nextButton(page).click();
  await expect(stepHeading(page)).toHaveText('Project');
  const uiBytes = await downloadBytes(await download(page, buildButton(page)));
  const pkg = JSON.parse(zipTexts(uiBytes, '/package.json')) as { scripts: Record<string, string>; devDependencies: Record<string, string> };
  expect(pkg.scripts).toMatchObject({
    'test:a11y': 'playwright test --grep @a11y --workers=1',
    'perf:k6': 'node tests/nonfunctional/k6/run.ts',
    audit: 'npm audit --audit-level=high',
  });
  expect(pkg.devDependencies['@axe-core/playwright']).toBe('4.14.1');
  expect(zipTexts(uiBytes, '/.github/workflows/tests.yml')).toContain('osv-scanner-action');
  const exported = await exportSelection(page);
  expect(uiBytes.equals(await cliZip(exported.bytes, 'my-test-framework'))).toBe(true);
});

test('TypeScript (plan 7i2): Compare options shows GitHub and npm downloads; the Project step estimates the build time per package manager', async ({ page }) => {
  await openApp(page);
  await switchTo(page, 'TypeScript');
  await expectSteps(page, TS_STEP_TITLES);

  // ESLint has no githubRepo of its own: the repository and the downloads come from its npm packages.
  await navButton(page, 'Code quality').click();
  await page.getByRole('button', { name: 'Compare options' }).click();
  const table = page.getByRole('table', { name: 'Options of the step Code quality' });
  await expect(table.getByRole('columnheader', { name: /^GitHub and npm \(as of \d{4}-\d{2}-\d{2}\)$/ })).toBeVisible();
  const eslint = table.getByRole('row').filter({ has: page.getByRole('rowheader', { name: /^ESLint/ }) });
  await expect(eslint).toContainText(/[\d,]+ stars/);
  await expect(eslint).toContainText(/eslint: [\d,]+ downloads a week/);

  // npm is the default package manager; pnpm has its own measurement.
  await navButton(page, 'Project').click();
  const panel = page.getByRole('region', { name: 'Complexity' });
  await expect(panel).toContainText(/Approximate build time: about \d+ s/);
  await expect(panel).toContainText('Measured with npm.');
  await navButton(page, 'Package manager').click();
  await page.locator('label.card-label', { hasText: /^pnpm/ }).click();
  await navButton(page, 'Project').click();
  await expect(panel).toContainText(/Approximate build time: about \d+ s/);
  await expect(panel).toContainText('Measured with pnpm.');
});
