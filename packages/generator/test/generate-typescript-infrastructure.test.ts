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
    expect(compose).toContain("'3307:3306'");
    expect(compose).toContain('podman compose run --rm tests');
    expect(compose).not.toMatch(/\bdocker compose\b/);
    expect(compose).toContain('image: localstack/localstack:4.14.0\n');
    // The tests service reads .env.<ENV> and passes the settings of every chosen service through, never a value.
    expect(compose).toContain('      - path: .env.${ENV:-dev}\n        required: false\n');
    for (const name of ['AUTH_CLIENT_SECRET', 'AUTH_USERNAME', 'VAULT_NAMESPACE', 'AWS_SECRET_ID', 'AWS_PROFILE']) {
      expect(compose).toContain(`      - ${name}\n`);
    }
    const testsService = compose.slice(compose.indexOf('  tests:'), compose.indexOf('\n\n', compose.indexOf('  tests:')));
    expect(testsService).not.toMatch(/^ {6}- [A-Z_]+=/m);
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
