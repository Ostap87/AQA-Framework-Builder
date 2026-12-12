import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSelection, resolve, validateSelection } from '@fb/engine';
import type { Catalog, ProjectInfo, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';
import type { TemplateSource } from '../src/template-source.ts';

const TEMPLATES = join(import.meta.dirname, '../../../templates/java');
const META = { generatorVersion: '0.1.0' };

const project: ProjectInfo = {
  name: 'Demo Tests',
  artifactId: 'demo-tests',
  groupId: 'com.example',
  basePackage: 'com.example.demo',
  version: '0.1.0-SNAPSHOT',
  description: 'Automated tests for the demo product',
  environments: ['dev', 'stage'],
  includeExamples: true,
};

function fsSource(root: string): TemplateSource {
  return {
    list(folder) {
      const dir = join(root, folder);
      if (!existsSync(dir)) return [];
      return (readdirSync(dir, { recursive: true }) as string[])
        .filter((name) => statSync(join(dir, name)).isFile())
        .map((name) => `${folder}/${name.split(sep).join('/')}`)
        .sort();
    },
    read(path) {
      return readFileSync(join(root, path), 'utf8');
    },
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

function selectionOf(structure: 'single' | 'multi', choices: Record<string, string[]>): Selection {
  const base = defaultSelection(catalog, project);
  return { ...base, structure, choices: { ...base.choices, web: [], reports: [], ci: [], ...choices } };
}

function treeOf(structure: 'single' | 'multi', choices: Record<string, string[]>): FileTree {
  return generate(resolve(catalog, selectionOf(structure, choices)), templates, META);
}

function text(tree: FileTree, path: string): string {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return String(file.content);
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';
const ANDROID = { mobile: ['appium-android'], api: [] };

describe('Mobile step (plan 3g)', () => {
  it('is an optional multi-select step after Browsers with the platform and cloud options', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(4, 8)).toEqual(['web', 'browsers', 'mobile', 'api']);
    expect(catalog.steps.find((s) => s.id === 'mobile')).toMatchObject({ select: 'multi', required: false, order: 7 });
    expect(catalog.options.filter((o) => o.step === 'mobile').map((o) => o.id).sort()).toEqual([
      'appium-android', 'appium-ios', 'browserstack', 'sauce-labs',
    ]);
    expect(defaultSelection(catalog, project).choices['mobile'] ?? []).toEqual([]);
  });

  it('a cloud preset needs a platform; the two presets exclude each other', () => {
    const issues = (mobile: string[]) => validateSelection(catalog, selectionOf('single', { mobile }));
    expect(issues(['appium-android'])).toEqual([]);
    expect(issues(['appium-android', 'appium-ios', 'browserstack'])).toEqual([]);
    expect(issues(['browserstack'])).not.toEqual([]);
    expect(issues(['appium-android', 'browserstack', 'sauce-labs'])).not.toEqual([]);
  });

  it('multi-module: the Appium layer goes to framework-mobile, the tests only to mobile-tests', () => {
    // The only tests module sits at the root (with API too, both go under tests/).
    const tree = treeOf('multi', ANDROID);
    const lib = `framework/framework-mobile/${MAIN}/mobile`;
    for (const name of ['MobileConfig', 'MobileCapabilities', 'MobileDriverFactory', 'screens/BaseScreen', 'screens/LoginScreen']) {
      expect(tree.has(`${lib}/${name}.java`), name).toBe(true);
    }
    expect(tree.has('framework/framework-mobile/src/main/resources/mobile/android.properties')).toBe(true);
    expect(tree.has('framework/framework-mobile/src/main/resources/mobile/ios.properties')).toBe(false);
    const tests = [...tree.keys()].filter((p) => p.includes('/tests/mobile/'));
    expect(tests.sort()).toEqual([
      `mobile-tests/${TEST}/tests/mobile/MobileSessionDeviceTest.java`,
      `mobile-tests/${TEST}/tests/mobile/MobileSetupSmokeTest.java`,
    ]);
    expect(text(tree, 'mobile-tests/pom.xml')).toContain('<artifactId>demo-tests-framework-mobile</artifactId>');
    expect(text(tree, 'framework/framework-mobile/pom.xml')).toContain('<artifactId>java-client</artifactId>');
  });

  it('single module: one module holds both; java-client and the Selenium BOM share one version property', () => {
    const tree = treeOf('single', { mobile: ['appium-ios'], api: [] });
    expect(tree.has(`${MAIN}/mobile/MobileCapabilities.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/mobile/MobileSetupSmokeTest.java`)).toBe(true);
    expect(tree.has('src/main/resources/mobile/ios.properties')).toBe(true);
    const pom = text(tree, 'pom.xml');
    expect(pom).toContain('<java-client.version>11.1.0</java-client.version>');
    expect(pom).toContain('<artifactId>selenium-bom</artifactId>');
    expect(pom).toContain('<artifactId>error_prone_annotations</artifactId>');
    expect(text(tree, `${MAIN}/mobile/MobileCapabilities.java`)).toContain('XCUITestOptions');
    expect(text(tree, `${MAIN}/mobile/MobileCapabilities.java`)).not.toContain('UiAutomator2Options');
  });

  it('the default run and -Psmoke exclude the mobile tag; profile mobile runs only it', () => {
    const pom = text(treeOf('single', ANDROID), 'pom.xml');
    expect(pom).toContain('<excludedGroups>mobile</excludedGroups>');
    expect(pom).toMatch(/<id>mobile<\/id>[\s\S]*<groups>mobile<\/groups>[\s\S]*<excludedGroups combine\.self="override"><\/excludedGroups>/);
    const device = text(treeOf('single', ANDROID), `${TEST}/tests/mobile/MobileSessionDeviceTest.java`);
    expect(device).toContain('@Tag("mobile")');
    expect(device).toContain('APPIUM_URL');
  });

  it('with Testcontainers the excluded groups merge into docker,mobile', () => {
    const pom = text(
      treeOf('single', { ...ANDROID, db: ['jdbc', 'postgresql', 'testcontainers'] }),
      'pom.xml',
    );
    expect(pom).toContain('<excludedGroups>docker,mobile</excludedGroups>');
    expect(pom).not.toContain('<excludedGroups>mobile</excludedGroups>');
  });

  it('config keys and .env.example; cloud credentials only as environment variables', () => {
    const plain = treeOf('single', ANDROID);
    const props = text(plain, 'src/main/resources/config/dev.properties');
    expect(props).toContain('mobile.platform.name=android');
    expect(props).toContain('appium.url=\n');
    expect(props).not.toContain('mobile.cloud');
    expect(text(plain, '.env.example')).toContain('APPIUM_URL=');
    expect(text(plain, '.env.example')).not.toContain('SAUCE_');

    const cloud = treeOf('single', { mobile: ['appium-ios', 'sauce-labs'], api: [] });
    expect(text(cloud, 'src/main/resources/config/dev.properties')).toContain('mobile.platform.name=ios');
    expect(text(cloud, 'src/main/resources/config/dev.properties')).toContain('mobile.cloud=none');
    expect(text(cloud, 'src/main/resources/config/dev.properties')).not.toMatch(/sauce\.(username|access)/);
    expect(text(cloud, '.env.example')).toContain('SAUCE_USERNAME=\nSAUCE_ACCESS_KEY=');
    expect(text(cloud, `${MAIN}/mobile/MobileCapabilities.java`)).toContain('sauce:options');
    expect(text(cloud, `${MAIN}/mobile/MobileCapabilities.java`)).not.toContain('bstack:options');
  });

  it('with Cucumber only the Appium layer is generated, no mobile test classes; Serenity conflicts', () => {
    const tree = treeOf('single', { ...ANDROID, approach: ['cucumber'] });
    expect(tree.has(`${MAIN}/mobile/MobileDriverFactory.java`)).toBe(true);
    expect([...tree.keys()].filter((p) => p.includes('/tests/mobile/'))).toEqual([]);
    expect(validateSelection(catalog, selectionOf('single', { ...ANDROID, approach: ['serenity'] }))).not.toEqual([]);
  });

  it('without a mobile option nothing mobile is generated', () => {    const tree = treeOf('multi', { api: ['rest-assured'] });
    expect([...tree.keys()].filter((p) => /mobile/i.test(p))).toEqual([]);
    expect(text(tree, 'pom.xml')).not.toContain('java-client');
    expect(text(tree, 'README.md')).not.toContain('## Mobile tests');
  });

  it('README documents what runs without a device and what does not', () => {
    const readme = text(treeOf('multi', ANDROID), 'README.md');
    expect(readme).toContain('## Mobile tests');
    expect(readme).toContain('java-client 11.1.0');
    expect(readme).toContain('**What does not run by default.**');
    expect(readme).toContain('`./mvnw test -Pmobile`');
  });
});