import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { readCombo } from '../../../harness/combo.mjs';
import { generate } from '../src/generate.ts';
import type { FileTree } from '../src/generate.ts';

// Plan 7h: the infrastructure step of TypeScript (containers, a Playwright server, cloud browsers, identity providers,
// secrets).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'typescript'));
const META = { generatorVersion: '0.1.0' };

let catalog: Catalog;
const combo = (name: string): Selection =>
  readCombo(join(ROOT, 'harness', 'combos', `${name}.json`)).selection as Selection;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(ROOT, 'catalog', 'typescript'));
});

const withChoices = (base: string, choices: Record<string, string[]>, project: Partial<Selection['project']> = {}) => {
  const selection = combo(base);
  return {
    ...selection,
    project: { ...selection.project, ...project },
    choices: { ...selection.choices, ...choices },
  } as Selection;
};
const gen = (selection: Selection): FileTree => generate(resolve(catalog, selection), TEMPLATES, META);
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const paths = (tree: FileTree): string[] => [...tree.keys()];
const devDependency = (tree: FileTree, name: string): string | undefined => {
  const pkg = JSON.parse(text(tree, 'package.json')) as Record<string, Record<string, string> | undefined>;
  return pkg['devDependencies']?.[name] ?? pkg['dependencies']?.[name];
};
/** The services of compose.yaml: the keys indented by two spaces under `services:`. */
const composeServices = (tree: FileTree): string[] =>
  text(tree, 'compose.yaml')
    .split('\n')
    .filter((line) => /^ {2}[a-z][a-z0-9-]*:$/.test(line))
    .map((line) => line.trim().slice(0, -1));

const ALL_INFRA = [
  'docker',
  'playwright-server',
  'azure-playwright',
  'browserstack-web',
  'sauce-labs-web',
  'testmu-ai-web',
  'keycloak',
  'auth0',
  'okta',
  'entra-id',
  'generic-oidc',
  'hashicorp-vault',
  'aws-secrets-manager',
];

describe('TypeScript infrastructure step (plan 7h)', () => {
  it('the step sits between ci and learning, is optional and has the options of Java (without Selenium Grid)', () => {
    const steps = [...catalog.steps].sort((a, b) => a.order - b.order).map((s) => s.id);
    expect(steps.slice(-3)).toEqual(['ci', 'infrastructure', 'learning']);
    const step = catalog.steps.find((s) => s.id === 'infrastructure')!;
    expect(step.select).toBe('multi');
    expect(step.required).toBe(false);
    const visible = catalog.options.filter((o) => o.step === 'infrastructure' && o.status !== 'hidden').map((o) => o.id);
    expect(visible.sort()).toEqual([...ALL_INFRA, 'podman'].sort());
  });

  it('a project without infrastructure has none of its files, scripts or settings', () => {
    const tree = gen(combo('ts-defaults-node24-single'));
    const infraFiles = paths(tree).filter((p) =>
      /^(Dockerfile|compose\.yaml|\.dockerignore|browserstack\.yml|\.sauce\/|\.sauceignore|playwright\.service|infra\/|src\/(auth|secrets|infra)\/|tests\/infra\/)/.test(
        p,
      ),
    );
    expect(infraFiles).toEqual([]);
    const env = text(tree, 'src/config/env.ts');
    for (const name of ['PW_TEST_CONNECT_WS_ENDPOINT', 'CLOUD_BROWSER', 'AUTH_PROVIDER', 'VAULT_ADDR', 'AWS_REGION']) {
      expect(env).not.toContain(name);
    }
    expect(text(tree, 'playwright.config.ts')).not.toContain('connectOptions');
    expect(text(tree, 'README.md')).not.toContain('## Infrastructure');
  });

  it('the Dockerfile uses the Playwright image of the @playwright/test version and the Node.js of the build option', () => {
    for (const [build, node] of [
      ['node-22', '22.24.0'],
      ['node-24', '24.24.0'],
      ['node-26', '26.15.0'],
    ] as const) {
      const tree = gen(withChoices('ts-infra-docker-single', { build: [build] }));
      const dockerfile = text(tree, 'Dockerfile');
      const playwright = devDependency(tree, '@playwright/test')!;
      expect(playwright).toMatch(/^\d+\.\d+\.\d+$/);
      expect(dockerfile).toContain(`FROM mcr.microsoft.com/playwright:v${playwright}-noble\n`);
      expect(dockerfile).toContain(`FROM node:${node}-trixie-slim AS node\n`);
      expect(text(tree, 'compose.yaml')).toContain(`image: mcr.microsoft.com/playwright:v${playwright}-noble\n`);
      expect(text(tree, 'compose.yaml')).toContain(`playwright@${playwright} run-server`);
      expect(text(tree, 'src/infra/remoteBrowser.ts')).toContain(`PLAYWRIGHT_VERSION = '${playwright}'`);
    }
  });

  it('the Dockerfile and the README run the package manager of the project, never npx', () => {
    for (const buildtool of [['pnpm'], ['yarn']]) {
      const tree = gen(withChoices('ts-infra-docker-single', { buildtool }));
      const dockerfile = text(tree, 'Dockerfile');
      const readme = text(tree, 'README.md');
      expect(dockerfile).not.toMatch(/\bnpx\b/);
      expect(readme).not.toMatch(/\bnpx\b/);
      expect(dockerfile).toContain('npm install --global corepack@latest && corepack enable');
      expect(dockerfile).toContain(`CMD ${buildtool[0]} run test:smoke\n`);
      expect(text(tree, 'compose.yaml')).toContain(`docker compose run --rm tests ${buildtool[0]} run test`);
    }
    const npm = gen(combo('ts-infra-docker-single'));
    expect(text(npm, 'Dockerfile')).toContain('RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi\n');
    expect(text(npm, 'Dockerfile')).toContain('CMD npm run test:smoke\n');
  });

  it('compose.yaml holds the tests service and the servers of the chosen options, nothing else', () => {
    expect(composeServices(gen(combo('ts-infra-docker-single')))).toEqual(['tests', 'postgresql', 'playwright']);
    expect(composeServices(gen(withChoices('ts-infra-docker-single', { db: [], infrastructure: ['docker'] })))).toEqual([
      'tests',
    ]);
    const many = gen(
      withChoices('ts-infra-docker-single', {
        db: ['mysql', 'mariadb', 'mongodb', 'node-redis', 'testcontainers'],
        protocols: ['kafka', 'rabbitmq'],
        infrastructure: ['podman', 'keycloak', 'hashicorp-vault', 'aws-secrets-manager'],
      }),
    );
    expect(composeServices(many)).toEqual([
      'tests',
      'mysql',
      'mariadb',
      'mongodb',
      'redis',
      'kafka',
      'rabbitmq',
      'keycloak',
      'vault',
      'localstack',
    ]);
    const compose = text(many, 'compose.yaml');
    // MySQL and MariaDB together: MariaDB moves to 3307 on the host.
    expect(compose).toContain("'127.0.0.1:3307:3306'");
    expect(compose).toContain('podman compose run --rm tests');
    expect(compose).not.toMatch(/\bdocker compose\b/);
    expect(compose).toContain('image: localstack/localstack:4.14.0\n');
    // The tests service reads .env.<ENV>, and compose.env names the settings of every chosen service, never a value.
    expect(compose).toContain('      - path: .env.${ENV:-dev}\n        required: false\n');
    for (const name of ['AUTH_CLIENT_SECRET', 'AUTH_USERNAME', 'VAULT_NAMESPACE', 'AWS_SECRET_ID', 'AWS_SESSION_TOKEN']) {
      expect(text(many, 'compose.env').split('\n')).toContain(name);
    }
    expect(text(many, 'compose.env')).not.toMatch(/^[^#\n]*=/m);
  });

  it('the header of compose.yaml names the image tags of its own services only (review F5)', () => {
    const header = (tree: FileTree): string => text(tree, 'compose.yaml').split('services:')[0]!;
    expect(header(gen(combo('ts-infra-docker-single')))).toContain(
      '# The image tags are the ones of the @docker tests. Fixed versions: Playwright.\n' +
        '# The database tags follow a version line (postgres:17-alpine, for example).\n',
    );
    expect(header(gen(withChoices('ts-infra-docker-single', { db: [], infrastructure: ['docker'] })))).not.toContain(
      'image tags',
    );
    const starter = header(gen(combo('ts-starter-web-infrastructure-single')));
    expect(starter).toContain('Fixed versions: Playwright, Keycloak, and Vault.\n');
    expect(starter).not.toMatch(/LocalStack|database|broker/);
    const many = gen(
      withChoices('ts-infra-docker-single', {
        db: ['mysql', 'mongodb'],
        protocols: ['kafka', 'rabbitmq'],
        infrastructure: ['docker', 'hashicorp-vault', 'aws-secrets-manager'],
      }),
    );
    expect(header(many)).toContain('Fixed versions: Vault, LocalStack, Kafka, and RabbitMQ.\n');
    expect(header(many)).toContain('version line (mysql:8.4, for example)');
  });

  it('the README names the files of the chosen options and the sections it points to exist (review F5)', () => {
    const NAMED =
      /^(Dockerfile|compose\.yaml|infra\/keycloak\/|(?:.*\/)?src\/(?:auth|secrets|infra|docker)\/|(?:.*\/)?tests\/(?:infra|nonfunctional)\/)/;
    const combos = [
      'ts-infra-auth-multi',
      'ts-infra-cloud-single',
      'ts-infra-docker-single',
      'ts-infra-no-examples-single',
      'ts-infra-secrets-single',
      'ts-nf-a11y-visual-single',
      'ts-nf-load-multi',
      'ts-nf-no-examples-single',
      'ts-starter-minimal-single',
      'ts-starter-web-api-multi',
      'ts-starter-web-infrastructure-single',
      'ts-starter-web-nonfunctional-single',
    ];
    for (const name of combos) {
      const tree = gen(combo(name));
      const all = paths(tree);
      const readme = text(tree, 'README.md');
      // Every pointer of the form (see "A" and "B") names a section of the README.
      for (const [, section] of readme.matchAll(/\(see ((?:"[^"]+"(?:,? and |, )?)+)\)/g)) {
        for (const [, title] of section!.matchAll(/"([^"]+)"/g)) {
          expect(readme, `${name}: ${title}`).toContain(`\n## ${title}\n`);
        }
      }
      const start = readme.indexOf('Added by the chosen options');
      const added =
        start < 0
          ? []
          : readme
              .slice(start, readme.indexOf('\n\n', readme.indexOf('\n- ', start)))
              .split('\n')
              .filter((line) => line.startsWith('- `'));
      const named = added.flatMap((line) =>
        [...line.slice(0, line.indexOf('`:') + 1).matchAll(/`([^`]+)`/g)].map((m) => m[1]!),
      );
      for (const path of named) {
        expect(all.some((p) => p === path || p.startsWith(path)), `${name}: ${path}`).toBe(true);
      }
      const folders = new Set(all.map((p) => NAMED.exec(p)?.[1]).filter((p): p is string => p !== undefined));
      for (const folder of folders) expect(named, `${name}: ${folder}`).toContain(folder);
      const specs = /^└── tests\/ +specs \(\*\.spec\.ts\): (.+)$/m.exec(readme)?.[1];
      for (const entry of specs?.split(', ') ?? []) {
        expect(all, `${name}: tests/${entry}`).toContainEqual(expect.stringMatching(new RegExp(`^tests/${entry}`)));
      }
    }
    const webOnly = text(gen(withChoices('ts-starter-web-infrastructure-single', { api: [] })), 'README.md');
    expect(webOnly).toContain('and the web examples run against it.');
    expect(webOnly).toContain('specs (*.spec.ts): web/, config.spec.ts\n');
    expect(webOnly).toContain('Put page objects in `src/pages` and specs in `tests/`.');
    const starter = text(gen(combo('ts-starter-web-infrastructure-single')), 'README.md');
    expect(starter).toContain('and the web and API examples run against it.');
    expect(starter).toContain('specs (*.spec.ts): web/, api/, config.spec.ts\n');
    expect(starter).toContain('Put page objects in `src/pages`, API clients in `src/api` and specs in `tests/`.');
    expect(starter).toContain(
      '`VAULT_NAMESPACE`). `docker compose --profile secrets up -d` starts a dev server.\n\nThe smoke tests use',
    );
  });

  it('compose.yaml publishes every port of every server on 127.0.0.1 only (FU-1, as Java R-J520)', () => {
    const tree = gen(
      withChoices('ts-infra-docker-single', {
        db: ['postgresql', 'mysql', 'mariadb', 'mssql', 'oracle', 'mongodb', 'ioredis', 'testcontainers'],
        protocols: ['kafka', 'rabbitmq'],
        infrastructure: ['docker', 'playwright-server', 'keycloak', 'hashicorp-vault', 'aws-secrets-manager'],
      }),
    );
    const compose = text(tree, 'compose.yaml');
    const published: string[] = [];
    let inPorts = false;
    for (const line of compose.split('\n')) {
      if (line === '    ports:') inPorts = true;
      else if (inPorts && line.startsWith('      - ')) published.push(line);
      else inPorts = false;
    }
    expect(published).toHaveLength(14);
    for (const line of published) expect(line).toMatch(/^ {6}- '127\.0\.0\.1:\d+:\d+'$/);
    expect(compose).not.toMatch(/^ {6}- '\d+:\d+'$/m);
    expect(compose).toContain('published on 127.0.0.1 only');
    expect(text(tree, 'README.md')).toContain('The ports are published on 127.0.0.1 only');
  });

  it('no file carries a secret: credentials come from the environment, the local containers have marked passwords', () => {
    const tree = gen(combo('ts-infra-no-examples-single'));
    const example = text(tree, '.env.example');
    for (const name of [
      'LT_ACCESS_KEY',
      'BROWSERSTACK_ACCESS_KEY',
      'SAUCE_ACCESS_KEY',
      'AUTH_CLIENT_SECRET',
      'AUTH_PASSWORD',
      'VAULT_TOKEN',
      'PLAYWRIGHT_SERVICE_URL',
    ]) {
      expect(example).toMatch(new RegExp(`^${name}=$`, 'm'));
    }
    expect(text(tree, 'browserstack.yml')).not.toMatch(/userName|accessKey/);
    expect(text(tree, '.sauce/config.yml')).not.toMatch(/^\s*(username|accessKey|access_key):/im);
    const withExamples = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const infraFile = /^(Dockerfile|compose\.yaml|\.env\.example|browserstack\.yml|\.sauce\/|infra\/|src\/(auth|secrets|infra)\/|tests\/infra\/)/;
    for (const [path, content] of [...withExamples].filter(([path]) => infraFile.test(path))) {
      const body = typeof content.content === 'string' ? content.content : '';
      // Every password of the infrastructure files is a marked local-only value, a stub value or a placeholder.
      for (const match of body.matchAll(/(?:password|secret|token)['"]?\s*[:=]\s*['"]([^'"\s<>]{6,})['"]/gi)) {
        expect(match[1], `${path}: ${match[0]}`).toMatch(/local-only|stub|test|fake|^\$\{/);
      }
    }
  });

  it('a multi-module project with pnpm keeps the infrastructure code in the core module and the files at the root', () => {
    const tree = gen(combo('ts-infra-auth-multi'));
    const all = paths(tree);
    expect(all).toContain('framework/framework-core/src/auth/authClient.ts');
    expect(all).toContain('framework/framework-core/src/auth/authProviders.ts');
    expect(all).toContain('framework/framework-core/tests/infra/keycloak.spec.ts');
    expect(all).toContain('infra/keycloak/aqa-realm.json');
    expect(text(tree, 'framework/framework-core/tests/infra/keycloak.spec.ts')).toContain(
      "resolve(import.meta.dirname, '..', '..', '..', '..', 'infra', 'keycloak', 'aqa-realm.json')",
    );
    expect(text(tree, 'README.md')).not.toMatch(/\bnpx\b/);
    const scripts = (JSON.parse(text(tree, 'package.json')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['test:docker']).toContain('--grep @docker');
    expect(scripts['test:cloud']).toContain('--grep @cloud');
    expect(scripts['test:smoke']).toContain('--grep-invert');
    const providers = text(tree, 'framework/framework-core/src/auth/authProviders.ts');
    for (const id of ['keycloak', "'entra-id'", 'okta', 'auth0', "'generic-oidc'"]) expect(providers).toContain(id);
  });

  it('the AuthClient refuses http to another host than localhost, URLs with user info and redirects, as Java (FU-2)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain("const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);");
    expect(client).toContain("redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS)");
    expect(client).toContain('export const MAX_LIFETIME_SECONDS = 86_400;');
    expect(client).toContain('must be an https URL (http only to localhost, or with AUTH_ALLOW_HTTP=true).');
    expect(client).toContain('withoutOneSlash(announced) !== withoutOneSlash(issuer)');
    expect(client).toContain('token_endpoint: this.#checkedUrl(endpoint, `the token_endpoint of ${url}`');
    // The errors name neither the token endpoint nor the cause of a network failure.
    expect(client).not.toContain('the token endpoint ${endpoint}');
    expect(client).not.toMatch(/new Error\([^)]*\{ cause/);
    expect(text(tree, 'src/config/env.ts')).toContain(
      "allowHttp: ['1', 'true', 'yes'].includes(read('AUTH_ALLOW_HTTP', '').toLowerCase()),",
    );
    expect(text(tree, 'src/auth/authProviders.ts')).toContain('allowHttp: auth.allowHttp,');
    expect(text(tree, '.env.example')).toMatch(/^AUTH_ALLOW_HTTP=$/m);
    expect(text(tree, 'compose.env')).toMatch(/^AUTH_PASSWORD\nAUTH_ALLOW_HTTP$/m);
    expect(text(tree, 'tests/infra/keycloak.spec.ts')).toContain('allowHttp: true,');
    expect(text(tree, 'README.md')).toContain('set\n`AUTH_ALLOW_HTTP=true` for them');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec.match(/\{ tag: '@smoke' \}/g)).toHaveLength(22);
    for (const name of [
      'the errors of the request context leave out the bearer token',
      'a Playwright whose requests cannot be masked is refused, without the token',
      'a URL that can hide a password is refused without showing it',
      'http only to localhost, unless allowHttp (AUTH_ALLOW_HTTP) is set',
      'the discovery document must name the configured issuer',
      'a redirect of the discovery or the token endpoint is not followed',
      'expires_in: a number only, cached for a day at most, not when not positive',
      'a short-lived token is cached for half its lifetime',
      'parallel callers share one token request, also at a renewal',
      'a token that is not a Bearer token is refused',
      'a placeholder left in the settings is named before any request',
      'a secret with < or > in it is not a placeholder',
    ])
      expect(spec).toContain(`'${name}'`);
  });

  it('the AuthClient refuses placeholders and other token types, and the providers share one client (R-T800..R-T803)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: false }));
    const client = text(tree, 'src/auth/authClient.ts');
    for (const name of ['TOKEN_URL', 'ISSUER', 'CLIENT_ID', 'SCOPE', 'AUDIENCE', 'CLIENT_SECRET', 'USERNAME', 'PASSWORD'])
      expect(client, name).toMatch(new RegExp(`refusePlaceholder\\(\\w+, 'AUTH_${name}'`));
    // The message names the variable only, never the value.
    expect(client).toContain('`AuthClient: replace the placeholder in ${variable} with the value of your provider.`');
    expect(client).toContain("type.toLowerCase() !== 'bearer'");
    expect(client).toContain('Math.min(REFRESH_MARGIN_MS, lifetimeMs / 2)');
    expect(text(tree, 'src/auth/authProviders.ts')).toContain('const clients = new Map<string, AuthClient>();');
  });

  it('the AuthClient refuses an @ in the query of a URL as in its path, without showing the URL (FU-6)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain("parsed.search.includes('@') ||");
    expect(client).toContain('must be a plain URL, without user info, an @ after its host (percent-encode');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    const plain = spec.slice(spec.indexOf("'a URL that can hide a password"), spec.indexOf("'http only to localhost"));
    expect(plain).toContain("'https://svc:12?' + FAKE + '@idp.example.test/realms/x',");
    expect(text(tree, 'README.md')).toContain('or an `@` after its host (`https://svc:12?<password>@idp` reads as the host `svc`)');
  });

  it('the error for an @ after the host tells how to keep a literal @ (Q-3)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    expect(text(tree, 'src/auth/authClient.ts')).toContain(
      'an @ after its host (percent-encode a literal @ as %40), a backslash, whitespace or control characters.`,',
    );
    expect(text(tree, 'tests/infra/authClient.spec.ts')).toContain(
      "expect(message, url).toContain('percent-encode a literal @ as %40');",
    );
    expect(text(tree, 'README.md')).toContain('is refused without being echoed\n(percent-encode a literal `@` as `%40`)');
  });

  it('the discovered userinfo_endpoint is checked as the token endpoint; the Keycloak example does not follow a redirect (S-2)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    expect(text(tree, 'src/auth/authClient.ts')).toContain(
      '? { userinfo_endpoint: this.#checkedUrl(userinfo, `the userinfo_endpoint of ${url}`, true, httpsOnly) }',
    );
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec).toContain("const userinfos = ['https://aqa:' + FAKE + '@idp.example.test/userinfo', 'http://idp.example.test/userinfo'];");
    expect(spec.match(/\{ tag: '@smoke' \}/g)).toHaveLength(22);
    const keycloak = text(tree, 'tests/infra/keycloak.spec.ts');
    expect(keycloak).toContain("await fetch(userinfo!, { headers: { authorization }, redirect: 'manual' });");
    expect(keycloak).toContain("await fetch(userinfo!, { redirect: 'manual' });");
  });

  it('discovery() returns a frozen document: a caller cannot replace a checked endpoint (R-T701)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain('    return Object.freeze({\n      issuer: announced,\n');
    expect(client).toContain('Frozen: its URLs were checked. */\n  discovery(): Promise<Discovery> {');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec).toContain("{ token_endpoint: 'http://idp.example.test/token' })).toThrow(TypeError);");
    expect(spec).toContain('expect(await client.tokenEndpoint()).toBe(`${issuer}/token`);');
  });

  it('errors and describeAuthSettings() show a URL up to its path, its query masked (S-3)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain("return end < 0 ? url : `${url.slice(0, end + 1)}***`;");
    expect(client).toContain('`AuthClient: ${what} (${masked(url)}) must be an https URL');
    expect(client).toContain('`AuthSettings[issuer=${masked(issuer)}, tokenUrl=${masked(tokenUrl)}');
    expect(client).not.toContain('masked(url, ');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec).toContain("const withKey = 'http://idp.example.test/token?code=' + FAKE;");
    expect(spec).toContain("'(http://idp.example.test/token?***)',");
    expect(spec).toContain("expect(describeAuthSettings(withQuery)).not.toContain('tenant=a');");
  });

  it('the README tells that only the query of a URL is masked, so a key never goes in a path segment (R2-S2)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    expect(text(tree, 'README.md')).toContain(
      'Errors and the printed settings show a URL up to its path, with the query masked: a key goes in the query of\n' +
        '`AUTH_TOKEN_URL` or in `AUTH_CLIENT_SECRET`, never in a path segment (`https://idp/<key>/token`), which is shown as is.\n',
    );
  });

  it('authSettings() prints without the client secret and the password, as Settings.toString() in Java (S-5)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain('export function redactedAuthSettings(settings: AuthSettings): AuthSettings {');
    expect(client).toContain("[Symbol.for('nodejs.util.inspect.custom')]: { value: () => describeAuthSettings(settings) },");
    expect(client).toContain('toJSON: { value: () => redacted },');
    const providers = text(tree, 'src/auth/authProviders.ts');
    expect(providers).toContain("import { AuthClient, redactedAuthSettings } from './authClient.ts';");
    expect(providers).toContain('  return redactedAuthSettings({\n    issuer: auth.issuer || example.issuer,');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec).toContain("test('the settings print without the secret and the password', { tag: '@smoke' }, () => {");
    expect(spec).toContain("expect(printed).not.toContain('stub-password');");
    expect(text(tree, 'README.md')).toContain('`authSettings()` prints (`console.log`, `JSON.stringify`) without the client secret');
  });

  it('a copy of authSettings() is not redacted: the README says so and a spec pins it (R2-S1)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const readme = text(tree, 'README.md');
    expect(readme).toContain('but only when that object itself is printed or serialised: a spread or other copy, `console.table`');
    expect(readme).toContain('and `env.auth` holds them too.\nDo not copy, tabulate or deep-compare the settings in logs or assertions.');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec).toContain("test('a copy of the settings is not redacted: print the settings themselves', { tag: '@smoke' }, () => {");
    expect(spec).toContain('expect(JSON.stringify(copy)).toContain(CLIENT_SECRET);');
  });

  it('AUTH_ALLOW_HTTP does not let an https issuer discover an http token endpoint on another host (FU-7)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain("const httpsOnly = new URL(issuer).protocol === 'https:';");
    expect(client).toContain(
      'token_endpoint: this.#checkedUrl(endpoint, `the token_endpoint of ${url}`, true, httpsOnly),',
    );
  });

  it('an https issuer cannot discover an http endpoint, not even on a loopback host (S-4)', () => {
    const tree = gen(withChoices('ts-infra-no-examples-single', {}, { includeExamples: true }));
    const client = text(tree, 'src/auth/authClient.ts');
    expect(client).toContain(
      "if (httpsOnly) throw new Error(`AuthClient: ${what} (${masked(url)}) must be an https URL, as the issuer is.`);",
    );
    expect(client).not.toContain('an http issuer');
    const spec = text(tree, 'tests/infra/authClient.spec.ts');
    expect(spec).toContain("tokenEndpoint = `${issuer}/token`;\n    expect(await viaStub(() => failure(new AuthClient(settings({ issuer: tls }))))).toContain(");
    expect(spec).not.toContain('and an http issuer');
    expect(text(tree, 'README.md')).toContain('discovered from an https issuer stay https, even to a loopback host)');
  });

  it('every option that uses Testcontainers pins the same version', () => {
    const tree = gen(combo('ts-infra-no-examples-single'));
    const versions = ['testcontainers', '@testcontainers/vault', '@testcontainers/localstack'].map((name) =>
      devDependency(tree, name),
    );
    expect(new Set(versions).size).toBe(1);
    expect(versions[0]).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('the browsers connect to a Playwright server, to TestMu AI or start locally', () => {
    const config = (infrastructure: string[]) =>
      text(gen(withChoices('ts-infra-docker-single', { db: [], infrastructure })), 'playwright.config.ts');
    expect(config(['playwright-server'])).toContain('connectOptions: remoteConnectOptions(env.browserWsEndpoint),');
    expect(config(['testmu-ai-web'])).toContain('connectOptions: cloudConnectOptions(),');
    expect(config(['playwright-server', 'testmu-ai-web'])).toContain(
      'connectOptions: remoteConnectOptions(env.browserWsEndpoint) ?? cloudConnectOptions(),',
    );
    expect(config(['docker'])).not.toContain('connectOptions');
  });

  it('the cloud runs are npm scripts of their own; the smoke tests only check the configuration', () => {
    const tree = gen(combo('ts-infra-cloud-single'));
    const scripts = (JSON.parse(text(tree, 'package.json')) as { scripts: Record<string, string> }).scripts;
    expect(scripts['test:browserstack']).toBe('browserstack-node-sdk playwright test');
    expect(scripts['test:sauce']).toBe('saucectl run');
    expect(scripts['test:azure']).toBe('playwright test --config=playwright.service.config.ts --workers=20');
    expect(scripts['test:cloud']).toContain('--grep @cloud');
    expect(text(tree, 'tsconfig.json')).toContain('"files": ["playwright.service.config.ts"]');
    expect(devDependency(tree, 'saucectl')).toBeUndefined();
    expect(text(tree, 'README.md')).toContain('npm install --global saucectl');
  });

  it('the README of a Vault project explains the licence, OpenBao and a CI login with GitHub OIDC', () => {
    const readme = text(gen(combo('ts-infra-secrets-single')), 'README.md');
    expect(readme).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(readme).toContain('`openbao/openbao:2.7.4`');
    expect(readme).toContain('.withEnvironment({ BAO_DEV_ROOT_TOKEN_ID: ROOT_TOKEN })');
    expect(readme).toContain('does not request\n`id-token: write`');
    expect(readme).toContain('      - uses: hashicorp/vault-action@v4\n');
    expect(readme).toContain('          url: ${{ env.VAULT_ADDR }}\n          method: jwt\n');
    expect(readme).toContain('          exportToken: true\n');
    expect(readme).toContain('    environment: ci\n    permissions:\n');
    expect(readme).toContain('          role: aqa-tests\n          jwtGithubAudience: https://vault.example.com\n');
    expect(readme).toContain("`bound_audiences` must be exactly the step's `jwtGithubAudience`");
    expect(readme).toContain('`sigstore`');
    expect(readme).toContain('repo:<owner>/<repo>:environment:ci');
    expect(readme).toContain('`token_ttl` (10 to 15 minutes)');
    // The GitHub OIDC login is about GitHub Actions: with another CI the README says nothing of a generated workflow.
    const jenkins = text(gen(withChoices('ts-infra-secrets-single', { ci: ['jenkins'] })), 'README.md');
    expect(jenkins).toContain('Business Source License 1.1 (BUSL-1.1)');
    expect(jenkins).not.toContain('Vault from a CI job');
    expect(jenkins).not.toContain('vault-action');
    const aws = text(gen(withChoices('ts-infra-secrets-single', { infrastructure: ['aws-secrets-manager'] })), 'README.md');
    expect(aws).not.toContain('OpenBao');
    expect(aws).not.toContain('vault-action');
  });
});
