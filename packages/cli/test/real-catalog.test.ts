import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyPreset, applyRequiredDefaults, defaultSelection, validateCatalog, validateSelection } from '@fb/engine';
import { loadCatalogFromDir, loadSchemas } from '../src/fs-catalog.ts';

const catalogDir = join(import.meta.dirname, '..', '..', '..', 'catalog', 'java');

const SLICE_IDS = [
  'adr',
  'agents-md',
  'allure',
  'allure-cucumber',
  'allure-testops',
  'allure3',
  'angus-mail',
  'appium-android',
  'appium-ios',
  'aspectj',
  'assertj',
  'auth0',
  'avro',
  'awaitility',
  'aws-sdk',
  'aws-secrets-manager',
  'axe-playwright',
  'axe-selenium',
  'azure-pipelines',
  'azure-repos',
  'azure-sdk',
  'azure-test-plans',
  'bitbucket',
  'bitbucket-pipelines',
  'bouncy-castle',
  'browserstack',
  'browserstack-web',
  'chaintest',
  'checkstyle',
  'chrome',
  'circleci',
  'classgraph',
  'classic',
  'commons-io',
  'commons-lang3',
  'commons-text',
  'cucumber',
  'cucumber-guice',
  'cucumber-picocontainer',
  'cucumber-spring',
  'data-csv',
  'data-excel',
  'data-json',
  'data-yaml',
  'datafaker',
  'dependabot',
  'dependency-check',
  'docker',
  'dotenv',
  'easy-random',
  'edge',
  'entra-id',
  'extentreports',
  'firefox',
  'flyway',
  'flyway-mysql',
  'flyway-oracle',
  'flyway-postgresql',
  'flyway-sqlserver',
  'gatling',
  'generic-oidc',
  'github',
  'github-actions',
  'gitlab',
  'gitlab-ci',
  'gitleaks',
  'google-cloud',
  'gradle',
  'graphql-rest-assured',
  'greenmail',
  'grpc-java',
  'gson',
  'guava',
  'guice',
  'h2',
  'hapi-fhir',
  'hashicorp-vault',
  'hibernate',
  'hibernate-validator',
  'hikaricp',
  'instancio',
  'jackson2',
  'jackson2-yaml',
  'jackson3',
  'jackson3-yaml',
  'java-17',
  'java-21',
  'java-25',
  'java-httpclient',
  'jdbc',
  'jdbi',
  'jedis',
  'jenkins',
  'jsch',
  'json-schema-validator',
  'jsonunit',
  'jsoup',
  'junit-pioneer',
  'junit5',
  'junit6',
  'kafka-clients',
  'karate',
  'keycloak',
  'lettuce',
  'liquibase',
  'loadable-component',
  'log4j2',
  'lombok',
  'manifold',
  'mapstruct',
  'mariadb',
  'minio',
  'mockito',
  'mockito-junit',
  'modbus-j2mod',
  'mongodb',
  'mqtt-hivemq',
  'mssql',
  'mybatis',
  'mysql',
  'nimbus-jose-jwt',
  'object-mother',
  'okhttp',
  'okta',
  'opcua-milo',
  'oracle',
  'owner',
  'pact',
  'page-factory',
  'pdfbox',
  'picocontainer',
  'playwright',
  'playwright-api',
  'playwright-server',
  'playwright-websocket',
  'pmd',
  'podman',
  'postgresql',
  'protobuf-java',
  'prowide-swift',
  'qase',
  'rabbitmq',
  'reflections',
  'renovate',
  'reportportal',
  'reportportal-log4j',
  'reportportal-logback',
  'rest-assured',
  'retrofit',
  'sauce-labs',
  'sauce-labs-web',
  'scpi-socket',
  'screenplay',
  'selenide',
  'selenium',
  'selenium-grid',
  'selenium-jupiter',
  'serenity',
  'serial-jserialcomm',
  'slf4j-logback',
  'smallrye-config',
  'snmp-snmp4j',
  'soap-rest-assured',
  'sonar',
  'spotbugs',
  'spotless',
  'spring-di',
  'spring-jdbc',
  'sqlite',
  'stagehand',
  'streaming-manifests',
  'surefire-rerun',
  'teamcity',
  'testcontainers',
  'testcontainers-mariadb',
  'testcontainers-mongodb',
  'testcontainers-mssql',
  'testcontainers-mysql',
  'testcontainers-oracle',
  'testcontainers-postgresql',
  'testmu-ai-web',
  'testng',
  'testng-retry',
  'testrail',
  'toxiproxy',
  'truth',
  'tutorial-en',
  'tutorial-uk',
  'typesafe-config',
  'visual-comparator',
  'webdrivermanager',
  'webkit',
  'websocket-okhttp',
  'websocket-tyrus',
  'xray',
  'zap',
  'zephyr-scale',
];

describe('real java catalog starters (plan 3f, R-P6)', () => {
  const combosDir = join(catalogDir, '..', '..', 'harness', 'combos');

  it('load in their order, each equal to its harness combo and valid with no issues', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const starters = catalog.starters ?? [];
    expect(starters.map((s) => s.id)).toEqual(['web-api', 'api-only', 'bdd-cucumber', 'minimal', 'legacy-testng', 'api-db', 'mobile-api', 'hardware-qat', 'protocols', 'web-nonfunctional', 'web-infrastructure']);
    for (const starter of starters) {
      const combo = JSON.parse(readFileSync(join(combosDir, `${starter.harnessCombo}.json`), 'utf8'));
      expect({ structure: starter.structure, choices: starter.choices }, starter.id).toEqual({
        structure: combo.structure,
        choices: combo.choices,
      });
      const selection = { project: combo.project, structure: starter.structure, choices: starter.choices };
      expect(validateSelection(catalog, selection), starter.id).toEqual([]);
      // A Ukrainian text saved through a non-UTF-8 shell turns into question marks.
      expect(`${starter.title.uk} ${starter.summary.uk}`, starter.id).not.toMatch(/\?\?/);
    }
  });
});

describe('real java catalog domain presets (plan 3l, R-P9)', () => {
  const combosDir = join(catalogDir, '..', '..', 'harness', 'combos');

  it('each equals its harness combo: the preset applied to the default selection with the combo JDK and structure', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const presets = catalog.presets ?? [];
    expect(presets).toHaveLength(14);
    for (const preset of presets) {
      const combo = JSON.parse(readFileSync(join(combosDir, `${preset.harnessCombo}.json`), 'utf8'));
      expect(combo.preset, preset.id).toBe(preset.id);
      const base = defaultSelection(catalog, combo.project);
      const start = applyRequiredDefaults(catalog, {
        ...base,
        structure: combo.structure,
        choices: { ...base.choices, build: combo.choices.build },
      });
      const applied = applyPreset(catalog, start, preset.id).selection;
      expect(applied.choices, preset.id).toEqual(combo.choices);
      expect(validateSelection(catalog, { project: combo.project, structure: combo.structure, choices: combo.choices, preset: preset.id }), preset.id).toEqual([]);
      const uk = [preset.title.uk, preset.summary.uk, ...preset.notes.map((n) => n.uk), ...preset.recommends.map((r) => r.reason.uk)];
      expect(uk.join(' '), preset.id).not.toMatch(/\?\?/);
    }
  });
});

describe('real java catalog slice', () => {
  it('passes validateCatalog with no issues', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const schemas = await loadSchemas(catalogDir);
    expect(validateCatalog(catalog, schemas)).toEqual([]);
  });

  it('contains exactly the 196 slice options', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    expect(catalog.options.map((o) => o.id).sort()).toEqual(SLICE_IDS);
  });

  it('has every step file backed by at least one option', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const stepFiles = readdirSync(join(catalogDir, 'steps')).filter((f) => f.endsWith('.yaml'));
    expect(stepFiles.length).toBe(catalog.steps.length);
    for (const step of catalog.steps) {
      expect(catalog.options.filter((o) => o.step === step.id), step.id).not.toHaveLength(0);
    }
  });

  it('loads steps in the slice order with the agreed select/required flags', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    expect(catalog.steps.map((s) => [s.id, s.select, s.required])).toEqual([
      ['build', 'single', true],
      ['buildtool', 'single', false],
      ['runner', 'single', true],
      ['approach', 'single', true],
      ['web', 'multi', false],
      ['browsers', 'multi', false],
      ['mobile', 'multi', false],
      ['api', 'multi', false],
      ['protocols', 'multi', false],
      ['db', 'multi', false],
      ['hardware', 'multi', false],
      ['assertions', 'multi', false],
      ['data', 'multi', false],
      ['config', 'multi', false],
      ['logging', 'single', false],
      ['reports', 'multi', false],
      ['utilities', 'multi', false],
      ['tms', 'single', false],
      ['nonfunctional', 'multi', false],
      ['patterns', 'multi', false],
      ['vcs', 'single', true],
      ['ci', 'multi', false],
      ['quality', 'multi', false],
      ['infrastructure', 'multi', false],
      ['learning', 'single', false],
    ]);
    expect(catalog.catalogVersion).toBe('2026.12.33');
    expect(catalog.language).toBe('java');
  });

  it('comparison criteria (plan 3f2): runner, web and reports declare them; every standalone option fills all of them', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const withCriteria = catalog.steps.filter((s) => s.criteria !== undefined).map((s) => s.id);
    expect(withCriteria).toEqual(['runner', 'web', 'reports']);
    const filled = (stepId: string) =>
      catalog.options
        .filter((o) => o.step === stepId && o.criteria !== undefined)
        .map((o) => [o.id, Object.keys(o.criteria!).sort()]);
    expect(filled('runner')).toEqual(['junit5', 'junit6', 'testng'].map((id) => [id, ['javaFloor', 'parallel']]));
    expect(filled('web')).toEqual(['playwright', 'selenide', 'selenium'].map((id) => [id, ['autoWait', 'browsers']]));
    expect(filled('reports')).toEqual(
      ['allure', 'allure3', 'chaintest', 'extentreports', 'reportportal'].map((id) => [id, ['output', 'serverNeeded']]),
    );
  });

  it('allure with junit5 resolves to the 2.35.x line, junit6 to 3.x', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const allure = catalog.options.find((o) => o.id === 'allure');
    const versionFor = (runner: string) =>
      allure?.versions.find((v) => v.label === 'current' && v.requiresAnyOf?.includes(runner))?.version;
    expect(versionFor('junit5')).toMatch(/^2\.35\./);
    expect(versionFor('junit6')).toBe('3.1.1');
  });

  it('offers runner-specific allure variants', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const allure = catalog.options.find((o) => o.id === 'allure');
    const current = allure?.versions.filter((v) => v.label === 'current') ?? [];
    expect(current.map((v) => [v.requiresAnyOf, v.artifacts.map((a) => a.artifactId)])).toEqual([
      [['junit6'], ['allure-bom', 'allure-jupiter']],
      [['junit5'], ['allure-bom', 'allure-jupiter']],
      [['testng'], ['allure-bom', 'allure-testng']],
    ]);
  });

  it('allure-cucumber is a hidden auto option whose versions follow the Allure lines', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const allure = catalog.options.find((o) => o.id === 'allure');
    const adapter = catalog.options.find((o) => o.id === 'allure-cucumber');
    expect(adapter).toMatchObject({ step: 'reports', status: 'hidden', module: allure?.module });
    expect(adapter?.default).toBeUndefined();
    expect(allure?.autoInclude).toEqual(['aspectj', { option: 'allure-cucumber', ifSelected: ['cucumber'] }]);
    const lineOf = (o: typeof allure, runner: string) => o?.versions.find((v) => v.requiresAnyOf?.includes(runner))?.version;
    for (const runner of ['junit6', 'testng', 'junit5']) {
      expect(lineOf(adapter, runner), runner).toBe(lineOf(allure, runner));
    }
  });

  it('orders the steps build(1), buildtool(2), runner(3), approach(4), web(5) and so on', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    expect(catalog.steps.map((s) => [s.id, s.order])).toEqual([
      ['build', 1], ['buildtool', 2], ['runner', 3], ['approach', 4], ['web', 5], ['browsers', 6], ['mobile', 7], ['api', 8],
      ['protocols', 9], ['db', 10], ['hardware', 11], ['assertions', 12], ['data', 13], ['config', 14], ['logging', 15],
      ['reports', 16], ['utilities', 17], ['tms', 18], ['nonfunctional', 19], ['patterns', 20], ['vcs', 21], ['ci', 22],
      ['quality', 23], ['infrastructure', 24], ['learning', 25],
    ]);
  });

  it('screenplay stays on the Serenity BDD version (both are released together)', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const versionOf = (id: string) => catalog.options.find((o) => o.id === id)?.versions[0]?.version;
    expect(versionOf('screenplay')).toBe(versionOf('serenity'));
  });
  it('only the build tool, patterns and infrastructure steps list defaults: Maven (plan 6a, R-G1), the 13 patterns of spec step 16 (plan 3d4, R-P4) plus the driver factory (patterns parity), the local infrastructure (plan 3k)', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    expect(catalog.steps.filter((s) => s.defaults !== undefined).map((s) => s.id)).toEqual(['buildtool', 'patterns', 'infrastructure']);
    expect(catalog.steps.find((s) => s.id === 'buildtool')?.defaults?.map((d) => d.id)).toEqual(['maven']);
    expect(catalog.steps.find((s) => s.id === 'infrastructure')?.defaults?.map((d) => d.id)).toEqual(['local-browsers', 'local-appium', 'wiremock']);
    const defaults = catalog.steps.find((s) => s.id === 'patterns')?.defaults ?? [];
    expect(defaults.map((d) => d.id)).toEqual([
      'page-object', 'base-page', 'page-component', 'fluent', 'builder', 'factory', 'driver-factory', 'thread-local', 'strategy', 'service-object',
      'facade-steps', 'template-method', 'singleton-config', 'decorator-listener',
    ]);
    const optionIds = new Set(catalog.options.map((o) => o.id));
    for (const d of defaults) expect(optionIds.has(d.id), d.id).toBe(false);
  });
  it('approach: classic is the default without artifacts or templates; BDD options use root templates', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const byId = (id: string) => catalog.options.find((o) => o.id === id);
    expect(byId('classic')).toMatchObject({ step: 'approach', default: true, depth: 'full', module: 'root' });
    expect(byId('classic')?.templates).toBeUndefined();
    expect(byId('classic')?.versions.every((v) => v.artifacts.length === 0)).toBe(true);
    // The scenarios (features and the config / users steps) are shared; runner, hooks and web steps are not.
    expect(byId('cucumber')).toMatchObject({ step: 'approach', module: 'root', templates: ['bdd-scenarios', 'bdd-cucumber'] });
    expect(byId('serenity')).toMatchObject({ step: 'approach', module: 'root', templates: ['bdd-scenarios', 'bdd-serenity'] });
    expect(byId('cucumber')?.default).toBeUndefined();
    expect(byId('serenity')?.default).toBeUndefined();
  });

  it('cucumber and serenity: variants per runner, with the verified Maven Central sources', async () => {
    const catalog = await loadCatalogFromDir(catalogDir);
    const variants = (id: string) =>
      catalog.options.find((o) => o.id === id)?.versions.map((v) => [v.label, v.version, v.requiresAnyOf]);
    expect(variants('cucumber')).toEqual([
      ['current', '8.1.0', ['junit6']],
      ['current', '8.1.0', ['testng']],
      ['previous', '7.34.9', ['junit5']],
    ]);
    expect(variants('serenity')).toEqual([
      ['current', '5.4.2', ['junit6']],
    ]);
    const urls = (id: string) => catalog.options.find((o) => o.id === id)?.sourceUrls ?? [];
    expect(urls('cucumber')).toContain('https://repo1.maven.org/maven2/io/cucumber/cucumber-bom/maven-metadata.xml');
    expect(urls('serenity')).toContain('https://repo1.maven.org/maven2/net/serenity-bdd/serenity-core/maven-metadata.xml');
  });

  it('pins Groovy for REST Assured 6.3.0 and 7.0.0 to the version of their own POMs', async () => {
    // The true sources cannot be read offline: when a REST Assured variant or its groovy-bom changes, re-check the
    // POM and update both. groovy.version 5.0.8 (range [5.0,6.0)) in
    // https://repo1.maven.org/maven2/io/rest-assured/rest-assured-parent/6.3.0/rest-assured-parent-6.3.0.pom
    const REST_ASSURED_6_3_0_GROOVY = '5.0.8';
    // groovy.version 5.1.3 (range [4.0,7.0)) in
    // https://repo1.maven.org/maven2/io/rest-assured/rest-assured-parent/7.0.0/rest-assured-parent-7.0.0.pom
    const REST_ASSURED_7_0_0_GROOVY = '5.1.3';
    // 5.5.7 needs Groovy [4.0,5.0) (4.0.22 in its POM): Serenity's 4.0.29 is on the same line, so no BOM there.
    const catalog = await loadCatalogFromDir(catalogDir);
    const groovyBoms = catalog.options.flatMap((o) =>
      o.versions.flatMap((v) =>
        v.artifacts
          .filter((a) => a.groupId === 'org.apache.groovy' && a.artifactId === 'groovy-bom')
          .map((a) => ({ option: o.id, variant: v.version, scope: a.scope, version: a.version })),
      ),
    );
    expect(groovyBoms).toEqual([
      { option: 'rest-assured', variant: '6.3.0', scope: 'import', version: REST_ASSURED_6_3_0_GROOVY },
      { option: 'rest-assured', variant: '7.0.0', scope: 'import', version: REST_ASSURED_7_0_0_GROOVY },
    ]);
    const urls = catalog.options.find((o) => o.id === 'rest-assured')?.sourceUrls;
    for (const version of ['6.3.0', '7.0.0']) {
      expect(urls).toContain(
        `https://repo1.maven.org/maven2/io/rest-assured/rest-assured-parent/${version}/rest-assured-parent-${version}.pom`,
      );
    }
  });

  it('pins every explicit Jackson 2 version (e.g. the Cucumber jackson-bom) to the jackson2 option version', async () => {
    // Two version properties (jackson.version, jackson-bom.version) end up in one POM next to REST Assured: if they
    // drifted, the explicit jackson-databind entry would override the BOM and mix Jackson lines on one classpath.
    const catalog = await loadCatalogFromDir(catalogDir);
    const jackson2 = catalog.options.find((o) => o.id === 'jackson2');
    const jackson2Versions = new Set(jackson2?.versions.map((v) => v.version));
    expect(jackson2Versions.size).toBe(1);
    const pinned = catalog.options.flatMap((o) =>
      o.versions.flatMap((v) =>
        v.artifacts
          .filter((a) => a.groupId.startsWith('com.fasterxml.jackson') && a.version !== undefined)
          .map((a) => [o.id, v.version, `${a.groupId}:${a.artifactId}`, a.version]),
      ),
    );
    // The Cucumber 8 variants (JUnit 6 and TestNG) carry the jackson-bom import.
    expect(pinned.filter(([id, , ga]) => id === 'cucumber' && ga === 'com.fasterxml.jackson:jackson-bom')).toHaveLength(2);
    // jackson-annotations is released per minor line only (2.21, not 2.21.9), so it matches the minor of jackson2.
    const jackson2Minors = new Set([...jackson2Versions].map((v) => v.split('.').slice(0, 2).join('.')));
    for (const [id, variant, ga, version] of pinned) {
      const allowed = ga === 'com.fasterxml.jackson.core:jackson-annotations' ? jackson2Minors : jackson2Versions;
      expect(allowed.has(version!), `${id} ${variant} ${ga} ${version}`).toBe(true);
    }
  });

  it('keeps one Selenium line: every selenium-bom import is on the version of the selenium option', async () => {
    // Selenide, Serenity and the Appium options set the selenium-bom version per artifact, Selenium takes the variant version; the
    // generator writes one import, so a drift would silently pick one of them.
    const catalog = await loadCatalogFromDir(catalogDir);
    const selenium = catalog.options.find((o) => o.id === 'selenium');
    const seleniumVersions = new Set(selenium?.versions.map((v) => v.version));
    expect(seleniumVersions.size).toBe(1);
    const boms = catalog.options.flatMap((o) =>
      o.versions.flatMap((v) =>
        v.artifacts.filter((a) => a.artifactId === 'selenium-bom').map((a) => [o.id, a.version ?? v.version] as const),
      ),
    );
    expect(boms.map(([id]) => id).sort()).toEqual(['appium-android', 'appium-ios', 'selenide', 'selenium']);
    for (const [id, version] of boms) expect(seleniumVersions.has(version), `${id} ${version}`).toBe(true);
  });

  describe('option texts describe only what is generated', () => {
    const textOf = async (id: string, field: 'summary' | 'details'): Promise<{ en: string; uk: string }> => {
      const option = (await loadCatalogFromDir(catalogDir)).options.find((o) => o.id === id);
      if (!option) throw new Error(`no option ${id}`);
      return option[field] as { en: string; uk: string };
    };

    it('names only generated classes (tests, factories, pages, ApiClient)', async () => {
      const templateDir = join(catalogDir, '..', '..', 'templates', 'java');
      const generated = new Set(
        (readdirSync(templateDir, { recursive: true }) as string[]).map((f) => basename(f).replace(/\..*$/, '')),
      );
      // Classes and products of the libraries themselves that options name (Typesafe Config and Owner, the JUnit Pioneer annotation, ChainTest, the Xray annotation, Apple's XCUITest, the RabbitMQ client's ConnectionFactory, the former name LambdaTest of TestMu AI); not generated.
      const libraryClasses = new Set(['ConfigFactory', 'RetryingTest', 'ChainTest', 'XrayTest', 'PageFactory', 'XCUITest', 'ConnectionFactory', 'LambdaTest']);
      const catalog = await loadCatalogFromDir(catalogDir);
      for (const option of catalog.options) {
        for (const text of [option.summary.en, option.summary.uk, option.details.en, option.details.uk]) {
          for (const name of text.match(/\b[A-Z][A-Za-z]*(?:Test|Factory|Page)\b|\bApiClient\b/g) ?? []) {
            expect(generated.has(name) || libraryClasses.has(name), `${option.id} mentions ${name}`).toBe(true);
          }
        }
      }
    });

    it('allure: only the UI failure screenshot and REST Assured HTTP exchanges are attached', async () => {
      const { en, uk } = await textOf('allure', 'summary');
      expect(en).not.toMatch(/page source|test log/i);
      expect(uk).not.toMatch(/код сторінки|лог тесту/i);
      expect(en).toMatch(/screenshot/);
      expect(uk).toMatch(/скриншот/);
    });

    it('junit6: BaseTest does not take screenshots', async () => {
      const { en, uk } = await textOf('junit6', 'summary');
      expect(en).not.toMatch(/screenshot/i);
      expect(uk).not.toMatch(/скриншот/i);
    });

    it('testng: says that Maven runs do not use the suite XML files', async () => {
      const { en, uk } = await textOf('testng', 'details');
      expect(en).toContain('generated testng-*.xml suites are for running from the IDE');
      expect(uk).toContain('згенеровані testng-*.xml призначені для запуску з IDE');
    });

    it('playwright: the TestNG browser lifecycle lives in PlaywrightTest', async () => {
      const { en, uk } = await textOf('playwright', 'details');
      for (const text of [en, uk]) {
        expect(text).not.toContain('BaseTest');
        expect(text).toContain('PlaywrightTest');
      }
    });
  });
});
