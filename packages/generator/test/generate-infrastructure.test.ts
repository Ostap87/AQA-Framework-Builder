import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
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
/** The Playwright for Java version of the catalog: the Docker image tag and the run-server version follow it. */
const playwrightVersion = () => catalog.options.find((o) => o.id === 'playwright')!.versions[0]!.version;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

type Choices = Record<string, string[]>;

/** The catalog defaults without the Infrastructure step, plus `choices`. */
function selectionOf(structure: 'single' | 'multi', choices: Choices, includeExamples = true): Selection {
  const base = defaultSelection(catalog, { ...project, includeExamples });
  return {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: ['rest-assured'], reports: [], ci: [], infrastructure: [], ...choices },
  };
}

function treeOf(structure: 'single' | 'multi', choices: Choices, includeExamples = true): FileTree {
  return generate(resolve(catalog, selectionOf(structure, choices, includeExamples)), templates, META);
}

function text(tree: FileTree, path: string): string {
  const file = tree.get(path);
  if (!file) throw new Error(`missing ${path}`);
  return String(file.content);
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';
const CORE_LIB = 'framework/framework-core/src/main/java/com/example/demo';
const UI_LIB = 'framework/framework-ui/src/main/java/com/example/demo';
const UI_TEST = 'tests/ui-tests/src/test/java/com/example/demo';
const API_TEST = 'tests/api-tests/src/test/java/com/example/demo';

const INFRA = [
  'docker',
  'podman',
  'selenium-grid',
  'playwright-server',
  'browserstack-web',
  'sauce-labs-web',
  'testmu-ai-web',
  'keycloak',
  'entra-id',
  'okta',
  'auth0',
  'generic-oidc',
  'hashicorp-vault',
  'aws-secrets-manager',
];

const count = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

interface Compose {
  services: Record<
    string,
    {
      image?: string;
      build?: unknown;
      profiles?: string[];
      environment?: unknown;
      depends_on?: unknown;
      command?: unknown;
      ports?: string[];
    }
  >;
}
const composeOf = (tree: FileTree): Compose => parse(text(tree, 'docker-compose.yml')) as Compose;
/** Every image reference of the container files: compose `image:` values and Dockerfile `FROM` / `COPY --from=` images. */
function images(tree: FileTree): string[] {
  const compose = Object.values(composeOf(tree).services).flatMap((s) => (s.image ? [s.image] : []));
  const dockerfile = [...text(tree, 'Dockerfile').matchAll(/^(?:FROM\s+(\S+)|COPY\s+--from=(\S+))/gm)].map((m) => (m[1] ?? m[2])!);
  return [...compose, ...dockerfile];
}

describe('Infrastructure step (plan 3k)', () => {
  it('is the last optional multi-select step before Learning (plan 5d) with fourteen options; Docker is the only default', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order);
    expect(steps.at(-2)).toMatchObject({ id: 'infrastructure', select: 'multi', required: false, order: 24 });
    expect(catalog.options.filter((o) => o.step === 'infrastructure').map((o) => o.id).sort()).toEqual([...INFRA].sort());
    expect(defaultSelection(catalog, project).choices['infrastructure']).toEqual(['docker']);
    const groups = steps.at(-2)!.groups?.map((g) => g.id);
    expect(groups).toEqual(['containers', 'remote-browsers', 'cloud-browsers', 'auth', 'secrets']);
  });

  it('remote browsers need their engine; one container tool, cloud farm, auth provider and secret store', () => {
    const issues = (choices: Choices) => validateSelection(catalog, selectionOf('single', choices));
    expect(issues({ infrastructure: ['selenium-grid'] })).not.toEqual([]);
    expect(issues({ web: ['selenide'], infrastructure: ['selenium-grid'] })).toEqual([]);
    expect(issues({ web: ['playwright'], infrastructure: ['selenium-grid'] })).not.toEqual([]);
    expect(issues({ web: ['playwright'], infrastructure: ['playwright-server'] })).toEqual([]);
    expect(issues({ web: ['selenium'], infrastructure: ['playwright-server'] })).not.toEqual([]);
    expect(issues({ approach: ['serenity'], web: ['selenium'], infrastructure: ['selenium-grid'] })).not.toEqual([]);
    expect(issues({ web: ['playwright'], infrastructure: ['browserstack-web'] })).not.toEqual([]);
    expect(issues({ web: ['selenium'], infrastructure: ['browserstack-web', 'sauce-labs-web'] })).not.toEqual([]);
    expect(issues({ web: ['selenium'], infrastructure: ['selenium-grid', 'testmu-ai-web'] })).toEqual([]);
    expect(issues({ infrastructure: ['docker', 'podman'] })).not.toEqual([]);
    expect(issues({ infrastructure: ['keycloak', 'okta'] })).not.toEqual([]);
    expect(issues({ infrastructure: ['hashicorp-vault', 'aws-secrets-manager'] })).not.toEqual([]);
    expect(issues({ utilities: ['azure-sdk'], infrastructure: ['aws-secrets-manager'] })).not.toEqual([]);
    expect(issues({ utilities: ['aws-sdk'], infrastructure: ['aws-secrets-manager'] })).toEqual([]);
  });

  it('Docker: a Dockerfile that runs the smoke tests on the project JDK, compose with the tests service, pinned images', () => {
    const tree = treeOf('single', { infrastructure: ['docker'] });
    const dockerfile = text(tree, 'Dockerfile');
    expect(dockerfile).toMatch(/^FROM eclipse-temurin:21\.0\.13\.1_2-jdk-noble$/m);
    expect(dockerfile).toContain('CMD ["test", "-Psmoke", "-Denv=dev"]');
    expect(dockerfile).toContain('ENTRYPOINT ["./mvnw", "-B"]');
    expect(text(tree, '.dockerignore')).toMatch(/^target\/?$/m);
    const compose = composeOf(tree);
    expect(Object.keys(compose.services)).toEqual(['tests']);
    expect(compose.services['tests']!.build).toBeDefined();
    for (const image of images(tree)) expect(image, image).toMatch(/^[\w./-]+:[\w.-]+$/);
    expect(images(tree).some((i) => i.endsWith(':latest'))).toBe(false);
    expect(text(tree, 'README.md')).toContain('docker compose run --rm tests');

    const java17 = text(treeOf('single', { build: ['java-17'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(java17).toContain('FROM eclipse-temurin:17.0.21.1_2-jdk-noble');
    const java25 = text(treeOf('single', { build: ['java-25'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(java25).toContain('FROM eclipse-temurin:25.0.5.1_2-jdk-noble');
  });

  it('the image has the browsers of the UI engine: the Playwright image or Chrome, with the JDK copied in', () => {
    const playwright = text(treeOf('single', { web: ['playwright'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(playwright.split('\n')).toContain(`FROM mcr.microsoft.com/playwright:v${playwrightVersion()}-noble`);
    expect(playwright).toContain('COPY --from=eclipse-temurin:21.0.13.1_2-jdk-noble /opt/java/openjdk /opt/java/openjdk');
    expect(playwright).toContain('PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1');
    const selenium = text(treeOf('single', { web: ['selenium'], infrastructure: ['docker'] }), 'Dockerfile');
    expect(selenium).toMatch(/^FROM selenium\/standalone-chrome:158\.0-chromedriver-158\.0-grid-4\.54\.0-20261124$/m);
    expect(selenium).toContain('COPY --from=eclipse-temurin:21.0.13.1_2-jdk-noble /opt/java/openjdk /opt/java/openjdk');
    // The image's launcher adds --no-sandbox; Selenium Manager would otherwise start the bare binary, which exits.
    expect(selenium).toMatch(/^ENV SE_BROWSER_PATH=\/usr\/bin\/google-chrome$/m);
  });

  it('compose has the services of the selection behind profiles', () => {
    const tree = treeOf('single', {
      web: ['selenium'],
      browsers: ['chrome', 'firefox'],
      protocols: ['kafka-clients', 'rabbitmq'],
      quality: ['sonar'],
      infrastructure: ['docker', 'selenium-grid', 'keycloak', 'hashicorp-vault'],
    });
    const { services } = composeOf(tree);
    expect(Object.keys(services)).toEqual([
      'tests',
      'selenium-hub',
      'chrome',
      'firefox',
      'keycloak',
      'vault',
      'kafka',
      'rabbitmq',
      'sonarqube',
    ]);
    expect(services['selenium-hub']!.profiles).toEqual(['grid']);
    expect(services['chrome']!.image).toBe('selenium/node-chrome:158.0-chromedriver-158.0-grid-4.54.0-20261124');
    expect(services['firefox']!.image).toBe('selenium/node-firefox:161.0-geckodriver-0.37.1-grid-4.54.0-20261124');
    expect(services['keycloak']!.image).toBe('quay.io/keycloak/keycloak:26.8.2');
    expect(services['vault']!.image).toBe('hashicorp/vault:2.2.2');
    expect(services['kafka']!.image).toBe('apache/kafka:4.4.0');
    expect(services['rabbitmq']!.image).toBe('rabbitmq:4.4.1-management-alpine');
    expect(services['sonarqube']!.image).toBe('sonarqube:26.12.0.136340-community');
    for (const name of Object.keys(services).filter((n) => n !== 'tests')) expect(services[name]!.profiles, name).toHaveLength(1);
    for (const image of images(tree)) expect(image, image).not.toMatch(/:latest$|^[^:]+$/);

    const playwright = composeOf(treeOf('single', { web: ['playwright'], infrastructure: ['docker', 'playwright-server'] }));
    expect(Object.keys(playwright.services)).toEqual(['tests', 'playwright']);
    expect(playwright.services['playwright']!.image).toBe(`mcr.microsoft.com/playwright:v${playwrightVersion()}-noble`);
    expect(playwright.services['playwright']!.command).toEqual(['/bin/sh', '-c', `npx -y playwright@${playwrightVersion()} run-server --port 3000 --host 0.0.0.0`]);

    // A published port is reachable from this machine only, not from every interface.
    const published = [services, playwright.services].flatMap((all) => Object.values(all).flatMap((s) => s.ports ?? []));
    expect(published.length).toBeGreaterThan(0);
    for (const port of published) expect(port, port).toMatch(/^127\.0\.0\.1:/);
  });

  it('Podman uses the same container files and documents the rootless socket', () => {
    const docker = treeOf('single', { infrastructure: ['docker'] });
    const podman = treeOf('single', { infrastructure: ['podman'] });
    expect(text(podman, 'Dockerfile')).toBe(text(docker, 'Dockerfile'));
    expect(text(podman, 'docker-compose.yml')).toBe(text(docker, 'docker-compose.yml'));
    expect(text(podman, 'README.md')).toContain('podman compose run --rm tests');
    // --userns is an option of `podman run`; `compose run` refuses it.
    expect(text(podman, 'README.md')).toMatch(/^podman run --rm --userns=keep-id .*container-target:/m);
    expect(text(podman, 'README.md')).not.toMatch(/compose run .*--userns/);
    expect(text(podman, 'README.md')).toContain('TESTCONTAINERS_RYUK_DISABLED');
  });

  it('remote Selenium: the factories switch to the grid or the farm only when configured', () => {
    const plain = treeOf('single', { web: ['selenium', 'selenide'] });
    expect(text(plain, `${MAIN}/ui/selenium/DriverFactory.java`)).not.toContain('RemoteBrowser');
    expect(text(plain, `${MAIN}/ui/selenide/SelenideFactory.java`)).not.toContain('RemoteBrowser');
    expect(plain.has(`${MAIN}/ui/remote/RemoteBrowser.java`)).toBe(false);

    const tree = treeOf('single', { web: ['selenium', 'selenide'], infrastructure: ['selenium-grid', 'browserstack-web'] });
    const driver = text(tree, `${MAIN}/ui/selenium/DriverFactory.java`);
    expect(count(driver, 'yield RemoteBrowser.start(options);')).toBe(3);
    expect(text(tree, `${MAIN}/ui/selenide/SelenideFactory.java`)).toContain('Configuration.remote = RemoteBrowser.url();');
    const remote = text(tree, `${MAIN}/ui/remote/RemoteBrowser.java`);
    expect(remote).toContain('"bstack:options"');
    expect(remote).toContain('https://hub.browserstack.com/wd/hub');
    expect(remote).not.toContain('sauce:options');
    expect(tree.has(`${TEST}/tests/infra/RemoteBrowserSmokeTest.java`)).toBe(true);
    expect(text(tree, `${TEST}/tests/infra/SeleniumGridContainerTest.java`)).toContain('@Tag("docker")');
    expect(text(tree, `${TEST}/tests/infra/BrowserFarmCloudTest.java`)).toContain('@Tag("cloud")');

    const config = text(tree, 'src/main/resources/config/dev.properties');
    expect(config).toMatch(/^browser\.remote\.url=$/m);
    expect(config).toMatch(/^browser\.cloud=none$/m);
  });

  it('the Playwright server: PlaywrightFactory connects when browser.remote.url is set', () => {
    const plain = text(treeOf('single', { web: ['playwright'] }), `${MAIN}/ui/playwright/PlaywrightFactory.java`);
    expect(plain).not.toContain('.connect(');
    const tree = treeOf('single', { web: ['playwright'], infrastructure: ['playwright-server'] });
    expect(text(tree, `${MAIN}/ui/playwright/PlaywrightFactory.java`)).toContain('.connect(');
    const check = text(tree, `${TEST}/tests/infra/PlaywrightServerContainerTest.java`);
    expect(check).toContain(`"mcr.microsoft.com/playwright:v${playwrightVersion()}-noble"`);
    expect(check).toContain(`"npx -y playwright@${playwrightVersion()} run-server`);
  });

  it('a cloud tag: skipped by default and in smoke, run by the cloud profile; old selections unchanged', () => {
    const farm = text(treeOf('single', { web: ['selenium'], infrastructure: ['sauce-labs-web'] }), 'pom.xml');
    expect(farm).toContain('<excludedGroups>cloud</excludedGroups>');
    expect(count(farm, '<id>cloud</id>')).toBe(1);
    const mixed = text(
      treeOf('single', { web: ['selenium'], nonfunctional: ['zap'], infrastructure: ['selenium-grid', 'okta', 'hashicorp-vault'] }),
      'pom.xml',
    );
    expect(mixed).toContain('<excludedGroups>docker,security,cloud</excludedGroups>');
    // Keycloak and Vault run in Docker; their checks need no cloud account.
    const local = text(treeOf('single', { infrastructure: ['keycloak', 'hashicorp-vault'] }), 'pom.xml');
    expect(local).toContain('<excludedGroups>docker</excludedGroups>');
    expect(local).not.toContain('<id>cloud</id>');
    expect(text(treeOf('single', {}), 'pom.xml')).not.toMatch(/<excludedGroups>|<id>cloud<\/id>/);
  });

  it('AuthClient: core code, a stub-backed smoke test and the provider check, written once in multi-module', () => {
    const tree = treeOf('multi', { web: ['selenium'], infrastructure: ['okta'] });
    expect(tree.has(`${CORE_LIB}/core/auth/AuthClient.java`)).toBe(true);
    expect(tree.has(`${CORE_LIB}/core/json/SimpleJson.java`)).toBe(true);
    const smoke = [...tree.keys()].filter((p) => p.endsWith('/AuthClientSmokeTest.java'));
    expect(smoke).toEqual([`${UI_TEST}/tests/infra/AuthClientSmokeTest.java`]);
    expect(text(tree, smoke[0]!)).toContain('@Tag("smoke")');
    expect(tree.has(`${UI_TEST}/tests/infra/AuthProviderCloudTest.java`)).toBe(true);
    expect(tree.has(`${API_TEST}/tests/infra/AuthProviderCloudTest.java`)).toBe(false);
    const config = text(tree, 'framework/framework-core/src/main/resources/config/dev.properties');
    expect(config).toMatch(/^auth\.issuer=$/m);
    expect(config).toContain('https://<your-okta-domain>/oauth2/default');
    expect(config).not.toMatch(/^auth\.client\.secret=/m);
    expect(tree.has(`${UI_LIB}/ui/remote/RemoteBrowser.java`)).toBe(false);
  });

  it('AuthClient: an @ in the query of a URL is refused as in its path, without showing the URL (FU-6)', () => {
    const tree = treeOf('single', { infrastructure: ['okta'] });
    const client = text(tree, `${MAIN}/core/auth/AuthClient.java`);
    expect(client).toContain('|| (uri.getRawQuery() != null && uri.getRawQuery().contains("@"))');
    expect(client).toContain('must be a plain URL, without user info, an @ after its host"');
    const smoke = text(tree, `${TEST}/tests/infra/AuthClientSmokeTest.java`);
    expect(smoke.slice(smoke.indexOf('void urlWithUserInfoIsRefused'), smoke.indexOf('void httpOnlyToLocalhost'))).toContain(
      '"https://svc:12?" + fake + "@idp.example.test/realms/x",',
    );
    expect(text(tree, 'README.md')).toContain('or an `@` after its host (`https://svc:12?<password>@idp` reads as the host `svc`)');
  });

  it('AuthClient: the error for an @ after the host tells how to keep a literal @ (Q-3)', () => {
    const tree = treeOf('single', { infrastructure: ['okta'] });
    expect(text(tree, `${MAIN}/core/auth/AuthClient.java`)).toContain(
      '+ " (percent-encode a literal @ as %40), a backslash, whitespace or control characters");',
    );
    expect(text(tree, `${TEST}/tests/infra/AuthClientSmokeTest.java`)).toContain(
      'assertTrue(message.contains("percent-encode a literal @ as %40"), message);',
    );
    expect(text(tree, 'README.md')).toContain('is refused without being echoed (percent-encode a literal `@` as `%40`)');
  });

  it('AuthClient: errors and Settings.toString() show a URL up to its path, its query masked (S-3)', () => {
    const tree = treeOf('single', { infrastructure: ['okta'] });
    const client = text(tree, `${MAIN}/core/auth/AuthClient.java`);
    expect(client).toContain('return end.find() ? url.substring(0, end.start() + 1) + "***" : url;');
    expect(client).toContain('throw new IllegalStateException(what + " (" + masked(url) + ") must be an https URL');
    expect(client).toContain('"Settings[issuer=" + masked(issuer) + ", tokenUrl=" + masked(tokenUrl)');
    expect(client).not.toContain('masked(url, ');
    const smoke = text(tree, `${TEST}/tests/infra/AuthClientSmokeTest.java`);
    expect(smoke).toContain('"/realms/stub/token?code=fake-key";');
    expect(smoke).toContain('assertFalse(message.contains("fake-key"), message);');
    expect(smoke).toContain('assertTrue(withQuery.toString().contains("tokenUrl=" + issuer + "/token?***"), withQuery.toString());');
  });

  it('the README tells that only the query of a URL is masked, so a key never goes in a path segment (R2-S2)', () => {
    expect(text(treeOf('single', { infrastructure: ['okta'] }), 'README.md')).toContain(
      'Errors and the printed settings (`Settings.toString()`) show a URL up to its path, with the query masked: a key goes in ' +
        'the query of `auth.token.url` (`AUTH_TOKEN_URL`) or in `AUTH_CLIENT_SECRET`, never in a path segment ' +
        '(`https://idp/<key>/token`), which is shown as is.',
    );
  });

  it('AuthClient: AUTH_ALLOW_HTTP does not let an https issuer discover an http token endpoint elsewhere (FU-7)', () => {
    const client = text(treeOf('single', { infrastructure: ['okta'] }), `${MAIN}/core/auth/AuthClient.java`);
    expect(client).toContain('URI issuer = checkedUrl(settings.issuer(), "auth.issuer (AUTH_ISSUER)", false);');
    expect(client).toContain('boolean httpsOnly = "https".equalsIgnoreCase(issuer.getScheme());');
    expect(client).toContain(
      'return checkedUrl(endpoint, "the token_endpoint of " + url, true, httpsOnly).toString();',
    );
    expect(client).toContain('(LOOPBACK_HOSTS.contains(host) || settings.allowHttp())');
  });

  it('AuthClient: an https issuer cannot discover an http token endpoint, not even on a loopback host (S-4)', () => {
    const tree = treeOf('single', { infrastructure: ['okta'] });
    expect(text(tree, 'README.md')).toContain('discovered from an https issuer stays https, even to a loopback host)');
    const client = text(tree, `${MAIN}/core/auth/AuthClient.java`);
    expect(client).toContain(`        if (httpsOnly) {
            throw new IllegalStateException(what + " (" + masked(url) + ") must be an https URL, as the issuer is");
        }
        if ("http".equals(scheme)`);
    expect(client).not.toContain('an http issuer');
  });

  it('AuthClient: a network failure is not chained, its stack trace cannot print what reason() leaves out (FU-8)', () => {
    for (const runner of ['junit6', 'testng']) {
      const tree = treeOf('single', { runner: [runner], infrastructure: ['okta'] });
      const client = text(tree, `${MAIN}/core/auth/AuthClient.java`);
      expect(client).toContain('"The identity provider is not reachable: " + reason(e, request.uri()));');
      expect(client).not.toContain('reason(e, request.uri()), e)');
      const smoke = text(tree, `${TEST}/tests/infra/AuthClientSmokeTest.java`);
      expect(smoke, runner).toContain('assertNull(error.getCause(), message);');
      expect(smoke, runner).toMatch(/^import static org\.(?:testng\.Assert|junit\.jupiter\.api\.Assertions)\.assertNull;$/m);
    }
  });

  it('AuthClient: the docs do not claim that the secret is read only from the environment (FU-13)', () => {
    const tree = treeOf('single', { infrastructure: ['okta'] });
    const client = text(tree, `${MAIN}/core/auth/AuthClient.java`);
    expect(client).not.toContain('are read only from the environment');
    expect(client).toContain('{@link ConfigLoader} would also read them from a system property or a {@code config/<env>} file.');
    const readme = text(tree, 'README.md');
    expect(readme).not.toContain('come from environment variables only');
    expect(readme).toContain('from a `config/<env>` file, so never put them there.');
  });

  it('compose passes every variable of .env.example through to the tests service, by name only (R-YR50)', () => {
    const variants: Selection['choices'][] = [
      { infrastructure: ['docker'] },
      { web: ['selenium'], db: ['jdbi', 'mongodb', 'jedis'], infrastructure: ['docker', 'selenium-grid', 'keycloak', 'hashicorp-vault'] },
      { web: ['selenium'], infrastructure: ['docker', 'browserstack-web', 'aws-secrets-manager'] },
      { web: ['selenium'], infrastructure: ['docker', 'sauce-labs-web'] },
      { web: ['selenium'], infrastructure: ['docker', 'testmu-ai-web'] },
      { web: ['playwright', 'selenium'], db: ['jdbi', 'flyway'], reports: ['reportportal'], tms: ['qase'], infrastructure: ['docker', 'generic-oidc'] },
      { hardware: ['scpi-socket'], infrastructure: ['docker'] },
      { mobile: ['appium-android', 'browserstack'], infrastructure: ['docker'] },
    ];
    for (const choices of variants) {
      const tree = treeOf('single', choices);
      if ('mobile' in choices) expect(text(tree, '.env.example')).toMatch(/^MOBILE_CLOUD=$/m);
      // "# RP_LAUNCH=" is documented too: a line to switch on, because its blank value would change the default.
      const documented = [...text(tree, '.env.example').matchAll(/^(?:# (?=RP_LAUNCH=))?([A-Z][A-Z0-9_]*)=/gm)].map((match) => match[1]!);
      expect(documented).toEqual(expect.arrayContaining(['BASE_URL', 'API_BASE_URL', 'DEMO_SUT_ENABLED', 'APP_USERNAME', 'APP_PASSWORD']));
      const env = composeOf(tree).services['tests']!.environment as string[];
      // Names without a value: the only fixed one is BROWSER_HEADLESS.
      expect(env.filter((entry) => entry.includes('='))).toEqual(['BROWSER_HEADLESS=true']);
      expect(new Set(env).size).toBe(env.length);
      expect(documented.filter((name) => !env.includes(name))).toEqual([]);
      // And the other way round; BROWSER_REMOTE_URL is passed on even without a remote browser.
      expect(env.filter((name) => !name.includes('=') && !documented.includes(name) && name !== 'BROWSER_REMOTE_URL')).toEqual([]);
      // A blank value of these two would replace the launch name and give Qase an unknown mode.
      expect(text(tree, '.env.example')).not.toMatch(/^(RP_LAUNCH|QASE_MODE)=$/m);
      if (documented.includes('QASE_MODE')) expect(text(tree, '.env.example')).toMatch(/^QASE_MODE=off$/m);
      // Compose removes an ENV of the image when its name is listed here and not set.
      const image = [...text(tree, 'Dockerfile').matchAll(/^ENV ([A-Z0-9_]+)=/gm)].map((match) => match[1]!);
      expect(image.filter((name) => env.includes(name))).toEqual([]);
    }
    const mobile = composeOf(treeOf('single', variants.at(-1)!)).services['tests']!.environment;
    expect(mobile).toEqual(
      expect.arrayContaining([
        'APPIUM_URL',
        'MOBILE_PLATFORM_NAME',
        'MOBILE_APP',
        'MOBILE_DEVICE_NAME',
        'MOBILE_PLATFORM_VERSION',
        'MOBILE_CLOUD',
        'BROWSERSTACK_USERNAME',
      ]),
    );
    const withoutExamples = treeOf('single', { infrastructure: ['docker'] }, false);
    for (const path of ['docker-compose.yml', '.env.example']) expect(text(withoutExamples, path)).not.toContain('DEMO_SUT_ENABLED');
    // Only what the project reads.
    const plain = composeOf(treeOf('single', { infrastructure: ['docker'] })).services['tests']!.environment;
    expect(plain).not.toContainEqual(expect.stringMatching(/^(DB|MONGO|REDIS|AWS|BROWSERSTACK|SAUCE|LT|APPIUM|MOBILE)_/));
  });

  it('compose passes the settings of ReportPortal and logging only where they are read, and never BROWSER_NAME (R-YR52)', () => {
    const treeWith = (choices: Choices) => treeOf('single', { infrastructure: ['docker'], ...choices });
    const names = (tree: FileTree) => composeOf(tree).services['tests']!.environment as string[];
    const rp = ['RP_ENABLE', 'RP_ENDPOINT', 'RP_API_KEY', 'RP_PROJECT'];
    const reporting = treeWith({ web: ['selenium'], logging: ['slf4j-logback'], reports: ['reportportal'] });
    expect(names(reporting)).toEqual(expect.arrayContaining([...rp, 'LOG_LEVEL']));
    // Every RP_* name of the README reaches the container.
    const documented = [...text(reporting, 'README.md').matchAll(/^\| `(RP_[A-Z_]+)`/gm)].map((match) => match[1]!);
    expect(documented).toEqual(rp);
    const plain = names(treeWith({ logging: [], reports: [] }));
    expect(plain).not.toContainEqual(expect.stringMatching(/^(RP_|LOG_LEVEL)/));
    // The image has the default browser only (Selenium) or no Edge (Playwright); the README says how to choose another one.
    for (const web of ['selenium', 'playwright']) {
      const tree = treeWith({ web: [web] });
      expect(names(tree)).not.toContain('BROWSER_NAME');
      expect(text(tree, 'README.md')).toContain('-e BROWSER_NAME=firefox tests');
    }
    expect(text(treeWith({ web: [] }), 'README.md')).not.toContain('BROWSER_NAME=firefox tests');
  });

  it('compose passes the documented variables that are not in .env.example only where they are read (R-J710)', () => {
    const names = (layout: 'single' | 'multi', choices: Choices) =>
      composeOf(treeOf(layout, { infrastructure: ['docker'], ...choices })).services['tests']!.environment as string[];
    const cases: [string[], Choices, Choices][] = [
      [['QASE_MODE', 'QASE_TESTOPS_API_TOKEN', 'QASE_TESTOPS_PROJECT'], { tms: ['qase'] }, {}],
      [['UI_ENGINE'], { web: ['playwright', 'selenium'] }, { web: ['playwright'] }],
      [['QAT_STATION', 'QAT_OPERATOR'], { hardware: ['scpi-socket'] }, {}],
      [['DB_MIGRATE'], { db: ['jdbi', 'flyway'] }, { db: ['jdbi'] }],
      [['API_CONNECT_TIMEOUT_SECONDS', 'API_READ_TIMEOUT_SECONDS'], { api: ['okhttp'] }, { api: [] }],
      [['PLAYWRIGHT_TRACE', 'PLAYWRIGHT_VIDEO'], { web: ['playwright'] }, { web: ['selenium'] }],
      [['VAULT_MOUNT', 'VAULT_NAMESPACE'], { infrastructure: ['docker', 'hashicorp-vault'] }, {}],
      [['RP_LAUNCH'], { reports: ['reportportal'] }, {}],
      [['AWS_SECRETS_ENDPOINT'], { infrastructure: ['docker', 'aws-secrets-manager'] }, {}],
    ];
    for (const [expected, read, notRead] of cases) {
      expect(names('single', read)).toEqual(expect.arrayContaining(expected));
      for (const name of expected) expect(names('single', notRead)).not.toContain(name);
    }
  });

  it('compose passes every key of the configuration file except the ones it sets or leaves to the config (R-J710)', () => {
    const choices: Choices[] = [
      { web: ['playwright', 'selenium'], db: ['jdbi', 'mongodb', 'jedis'], infrastructure: ['docker', 'keycloak', 'hashicorp-vault'] },
      { web: ['selenium'], infrastructure: ['docker', 'browserstack-web', 'aws-secrets-manager'] },
      { mobile: ['appium-android', 'browserstack'], infrastructure: ['docker'] },
    ];
    for (const choice of choices) {
      const tree = treeOf('single', choice);
      const config = text(tree, [...tree.keys()].find((path) => path.endsWith('config/dev.properties'))!);
      const keys = [...config.matchAll(/^([a-z][a-z0-9.]*)=/gm)].map((match) => match[1]!.toUpperCase().replaceAll('.', '_'));
      expect(keys).toContain('TIMEOUT_SECONDS');
      const env = (composeOf(tree).services['tests']!.environment as string[]).map((entry) => entry.split('=')[0]!);
      // env.name is the name of the file; browser.name depends on the browser of the image (R-YR52).
      expect(keys.filter((key) => !env.includes(key))).toEqual(expect.arrayContaining(['ENV_NAME']));
      expect(keys.filter((key) => !env.includes(key) && !['ENV_NAME', 'BROWSER_NAME'].includes(key))).toEqual([]);
    }
  });

  it('no generated text of a Java project advises a secret as a system property: the XML reports list them', () => {
    const files = [...treeOf('single', { web: ['selenium'], infrastructure: ['docker', 'browserstack-web'], quality: ['sonar'], reports: ['reportportal'], db: ['jdbc','postgresql','testcontainers'] })];
    const advice = files.flatMap(([path, file]) =>
      (typeof file.content === 'string' ? file.content : '').split('\n').filter((line) => /-D[\w.]*(token|password|api\.key|access\.key|secret)\b/.test(line)).map((line) => `${path}: ${line.trim()}`),
    );
    expect(advice.filter((line) => !line.includes('no -D'))).toEqual([]);
  });

  it('RemoteBrowser hides the login of a broken URL and says so to PMD, so the project passes its own verify (R-J712)', () => {
    const tree = treeOf('single', { web: ['selenium'], infrastructure: ['docker', 'selenium-grid'], quality: ['pmd'] });
    const source = text(tree, [...tree.keys()].find((path) => path.endsWith('/RemoteBrowser.java'))!);
    // The cause would repeat the URL with its user and password.
    expect(source).toContain('is not a URL: " + masked(url));');
    expect(source).toMatch(/@SuppressWarnings\("PMD\.PreserveStackTrace"\)[^\n]*\n {4}private static URL toUrl\(String url\)/);
  });

  it('README keeps the Allure results of a multi-module run: they are in target/ of the root, not of a module', () => {
    for (const tool of ['docker', 'podman']) {
      const readme = (layout: 'single' | 'multi', reports: string[]) =>
        text(treeOf(layout, { infrastructure: [tool], reports }), 'README.md');
      const multi = readme('multi', ['allure']);
      expect(multi).toContain(`\n${tool} cp aqa-run:/tests/tests ./container-tests\n${tool} cp aqa-run:/tests/target ./container-target\n`);
      expect(multi).toMatch(/ -v "\$PWD\/container-target:\/tests\/tests\/<module>\/target" -v "\$PWD\/container-allure:\/tests\/target" /);
      for (const other of [readme('multi', []), readme('single', ['allure'])]) expect(other).not.toContain('container-allure');
      expect(readme('multi', [])).not.toContain('aqa-run:/tests/target');
    }
  });

  it('SimpleJson passes the PMD rules of the project: no assignment in an operand, the cause is kept (R-J712)', () => {
    const tree = treeOf('single', { infrastructure: ['auth0'], quality: ['pmd'] });
    const source = text(tree, [...tree.keys()].find((path) => path.endsWith('/SimpleJson.java'))!);
    expect(source).not.toMatch(/\(pos(\+\+|--)\)/);
    expect(source).toMatch(/catch \(NumberFormatException e\) \{\n\s+throw new IllegalArgumentException\(.+, e\);/);
  });

  it('the tests run as an unprivileged user in every image (R-J711)', () => {
    const lines = (choices: Choices) =>
      text(treeOf('single', { infrastructure: ['docker'], ...choices }), 'Dockerfile').split('\n');
    const cases: [Choices, string, string][] = [
      [{}, 'tests', '/tests'],
      [{ buildtool: ['gradle'] }, 'tests', '/tests'],
      [{ web: ['playwright'] }, 'pwuser', '/tests'],
      [{ web: ['selenium'] }, 'seluser', '/home/seluser/tests'],
    ];
    for (const [choices, user, folder] of cases) {
      const file = lines(choices);
      const at = (line: string) => file.indexOf(line);
      expect(file.filter((line) => line.startsWith('USER '))).toEqual([`USER ${user}`]);
      expect(at(`COPY --chown=${user}:${user} . .`)).toBeGreaterThan(at(`WORKDIR ${folder}`));
      // The build (wrapper, dependencies) already runs as that user.
      const build = file.findIndex((line) => /^RUN chmod \+x (mvnw|gradlew)/.test(line));
      expect(build).toBeGreaterThan(at(`USER ${user}`));
      // docker run --user with the user of a Linux host: the project and the home stay writable.
      if (user !== 'seluser') {
        expect(at(`ENV HOME=/home/${user}`)).toBeGreaterThan(-1);
        expect(file[build]).toContain('chmod -R a+rwX /tests "$HOME"');
        // Java takes user.home from the user database, not from HOME: uid 1000 is `ubuntu` in these images.
        const home = file[build]!.includes('gradlew') ? `GRADLE_USER_HOME=/home/${user}/.gradle` : `MAVEN_OPTS=-Duser.home=/home/${user}`;
        expect(at(`ENV ${home}`), user).toBeGreaterThan(-1);
        expect(at(`ENV ${home}`), user).toBeLessThan(build);
        // Maven cannot overwrite the compiled files of another user.
        expect(file[build]!.includes('find . -name target -type d -prune -exec rm -rf {} +')).toBe(file[build]!.includes('mvnw'));
        // Gradle refuses a daemon folder of another user.
        expect(file[build]!.includes('rm -rf "$HOME/.gradle/daemon"')).toBe(file[build]!.includes('gradlew'));
      }
    }
  });

  it('.dockerignore keeps every .env file except .env.example out of the image (R-YR53)', () => {
    for (const layout of ['single', 'multi'] as const) {
      const tree = treeOf(layout, { infrastructure: ['docker'] });
      const lines = text(tree, '.dockerignore').split('\n');
      expect(lines).toEqual(expect.arrayContaining(['**/.env', '**/.env.*', '!**/.env.example']));
      // The last matching line wins.
      expect(lines.indexOf('!**/.env.example')).toBeGreaterThan(lines.indexOf('**/.env.*'));
      expect(text(tree, 'Dockerfile')).not.toContain('.env');
    }
  });

  it('compose passes every AUTH_* setting of AuthClient through to the tests service (FU-14)', () => {
    const tree = treeOf('single', { infrastructure: ['docker', 'okta'] });
    const env = composeOf(tree).services['tests']!.environment as string[];
    expect(env.filter((e) => e.startsWith('AUTH_'))).toEqual([
      'AUTH_ISSUER',
      'AUTH_TOKEN_URL',
      'AUTH_CLIENT_ID',
      'AUTH_CLIENT_SECRET',
      'AUTH_SCOPE',
      'AUTH_AUDIENCE',
      'AUTH_USERNAME',
      'AUTH_PASSWORD',
      'AUTH_ALLOW_HTTP',
    ]);
    const settings = text(tree, `${MAIN}/core/auth/AuthClient.java`);
    for (const key of [...settings.matchAll(/ConfigLoader\.get\("(auth\.[\w.]+)"/g)].map((m) => m[1]!)) {
      expect(env, key).toContain(key.toUpperCase().replace(/\./g, '_'));
    }
    expect(composeOf(treeOf('single', { infrastructure: ['docker'] })).services['tests']!.environment).not.toContainEqual(expect.stringMatching(/^AUTH_/));
  });

  it('Keycloak: the realm in infra/ and the test resources is the same file; a Docker check', () => {
    const tree = treeOf('single', { runner: ['testng'], infrastructure: ['docker', 'keycloak'] });
    const realm = text(tree, 'infra/keycloak/aqa-realm.json');
    expect(text(tree, 'src/test/resources/keycloak/aqa-realm.json')).toBe(realm);
    expect(JSON.parse(realm)).toMatchObject({ realm: 'aqa', enabled: true });
    const check = text(tree, `${TEST}/tests/infra/KeycloakContainerTest.java`);
    expect(check).toContain('groups = "docker"');
    expect(check).toContain('quay.io/keycloak/keycloak:26.8.2');
    expect(tree.has(`${TEST}/tests/infra/AuthProviderCloudTest.java`)).toBe(false);
    expect(text(tree, `${TEST}/tests/infra/AuthClientSmokeTest.java`)).toContain('groups = "smoke"');
  });

  it('secret stores: Vault over HTTP, AWS through the SDK; each with a stub smoke test', () => {
    const vault = treeOf('single', { infrastructure: ['hashicorp-vault'] });
    expect(text(vault, `${MAIN}/core/secrets/VaultSecretStore.java`)).toContain('X-Vault-Token');
    expect(vault.has(`${TEST}/tests/infra/VaultSecretStoreSmokeTest.java`)).toBe(true);
    expect(text(vault, `${TEST}/tests/infra/VaultContainerTest.java`)).toContain('hashicorp/vault:2.2.2');
    expect(text(vault, 'pom.xml')).not.toContain('awssdk');
    const vaultReadme = text(treeOf('single', { ci: ['github-actions'], infrastructure: ['hashicorp-vault'] }), 'README.md');
    expect(vaultReadme).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(vaultReadme).toContain('`openbao/openbao:2.7.4` and the variables `BAO_DEV_ROOT_TOKEN_ID` and `BAO_DEV_LISTEN_ADDRESS`');
    expect(vaultReadme).toContain('does not request `id-token: write`');
    expect(vaultReadme).toContain('      - uses: hashicorp/vault-action@v4\n        with:\n          url: ${{ env.VAULT_ADDR }}\n          method: jwt\n');
    expect(vaultReadme).toContain('          exportToken: true\n');
    expect(vaultReadme).toContain('    environment: ci\n    permissions:\n');
    expect(vaultReadme).toContain('          role: aqa-tests\n          jwtGithubAudience: https://vault.example.com\n');
    expect(vaultReadme).toContain("`bound_audiences` must be exactly the step's `jwtGithubAudience`");
    expect(vaultReadme).toContain('`sigstore`');
    expect(vaultReadme).toContain('repo:<owner>/<repo>:environment:ci');
    expect(vaultReadme).toContain('`token_ttl` (10 to 15 minutes)');
    // The GitHub OIDC login is about GitHub Actions: with another CI the README says nothing of a generated workflow.
    const jenkinsReadme = text(treeOf('single', { ci: ['jenkins'], infrastructure: ['hashicorp-vault'] }), 'README.md');
    expect(jenkinsReadme).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(jenkinsReadme).not.toContain('Vault from a CI job');
    expect(jenkinsReadme).not.toContain('vault-action');

    const aws = treeOf('single', { infrastructure: ['aws-secrets-manager'] });
    const pom = text(aws, 'pom.xml');
    expect(pom).toContain('<artifactId>secretsmanager</artifactId>');
    expect(pom).not.toContain('<artifactId>s3</artifactId>');
    expect(text(aws, `${MAIN}/core/secrets/AwsSecretStore.java`)).toContain('GetSecretValueRequest');
    expect(aws.has(`${TEST}/tests/infra/AwsSecretStoreSmokeTest.java`)).toBe(true);
    expect(aws.has(`${TEST}/tests/infra/AwsSecretsManagerCloudTest.java`)).toBe(true);
    expect(text(aws, 'README.md')).not.toContain('OpenBao');
  });

  it('no credential value in any generated file: the keys are blank or read from the environment', () => {
    const tree = treeOf('single', {
      web: ['selenium'],
      infrastructure: ['docker', 'selenium-grid', 'testmu-ai-web', 'auth0', 'aws-secrets-manager'],
    });
    const env = text(tree, '.env.example');
    for (const key of ['LT_USERNAME', 'LT_ACCESS_KEY', 'AUTH_CLIENT_SECRET', 'BROWSER_REMOTE_URL']) {
      expect(env, key).toMatch(new RegExp(`^${key}=$`, 'm'));
    }
    for (const [path, file] of tree) {
      const content = String(file.content);
      expect(content, path).not.toMatch(/^\s*(?:lt|auth\.client|aws)[\w.]*(?:secret|access\.key)\s*=\s*\S/im);
      expect(content, path).not.toMatch(/AKIA[0-9A-Z]{16}/);
    }
  });

  it('with Cucumber the infrastructure code is generated, the example checks are not', () => {
    const tree = treeOf('single', { approach: ['cucumber'], web: ['selenium'], infrastructure: ['docker', 'selenium-grid', 'keycloak', 'hashicorp-vault'] });
    expect(tree.has(`${MAIN}/ui/remote/RemoteBrowser.java`)).toBe(true);
    expect(tree.has(`${MAIN}/core/auth/AuthClient.java`)).toBe(true);
    expect(tree.has(`${MAIN}/core/secrets/VaultSecretStore.java`)).toBe(true);
    expect([...tree.keys()].filter((p) => p.includes('/tests/infra/'))).toEqual([]);
    expect(tree.has('docker-compose.yml')).toBe(true);
  });

  it('an old selection gets no container file and no infrastructure code', () => {
    const tree = treeOf('multi', { web: ['playwright'] });
    expect([...tree.keys()].filter((p) => /Dockerfile|docker-compose|\.dockerignore|\/infra\/|RemoteBrowser|AuthClient|SecretStore/.test(p))).toEqual([]);
    // The configuration file of an old selection ends as before: no blank line after its last key.
    expect(text(treeOf('single', { web: ['selenium'] }), 'src/main/resources/config/dev.properties')).toMatch(/[^\n]\n$/);
  });
});

it('Java: DB_MIGRATE is offered only with the examples, the only code that reads it', () => {
  for (const examples of [true, false]) {
    const selection = selectionOf('single', { db: ['jdbi', 'flyway'], infrastructure: ['docker'] }, examples);
    const tree = generate(resolve(catalog, selection), fsSource(TEMPLATES), META);
    expect(text(tree, '.env.example').includes('DB_MIGRATE='), String(examples)).toBe(examples);
    expect(text(tree, 'docker-compose.yml').includes('- DB_MIGRATE'), String(examples)).toBe(examples);
  }
});
