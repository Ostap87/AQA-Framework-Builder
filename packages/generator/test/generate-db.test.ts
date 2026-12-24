import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { XMLParser } from 'fast-xml-parser';
import { defaultSelection, evaluate, resolve, validateSelection } from '@fb/engine';
import type { Catalog, Option, ProjectInfo, ResolvedProject, Selection } from '@fb/engine';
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

function withFiles(base: TemplateSource, files: Record<string, string>): TemplateSource {
  return {
    list: (folder) => [...base.list(folder), ...Object.keys(files).filter((p) => p.startsWith(`${folder}/`))].sort(),
    read: (path) => files[path] ?? base.read(path),
  };
}

let catalog: Catalog;
let templates: TemplateSource;
beforeAll(async () => {
  catalog = await loadCatalogFromDir(join(import.meta.dirname, '../../../catalog/java'));
  templates = fsSource(TEMPLATES);
});

const SYNTH: Option = {
  id: 'synth-db',
  step: 'db',
  name: 'Synthetic DB',
  summary: { en: 'Synthetic.', uk: 'Синтетична.' },
  details: { en: 'Synthetic.', uk: 'Синтетична.' },
  status: 'active',
  pricing: { model: 'free' },
  license: { spdx: 'Apache-2.0' },
  depth: 'dependency',
  module: 'db',
  versions: [{ label: 'current', version: '1.0.0', artifacts: [] }],
  templates: ['synth-db'],
  verifiedAt: '2026-12-05',
  sourceUrls: ['https://example.com'],
};

const SYNTH_FILES = {
  'synth-db/src/main/java/{{packagePath}}/db/Repo.java': 'package x;\nclass Repo {}\n',
  'synth-db/src/test/java/{{packagePath}}/db/RepoTest.java': 'package x;\nclass RepoTest {}\n',
};

function synthetic(structure: 'single' | 'multi'): { resolved: ResolvedProject; tree: FileTree } {
  const withSynth: Catalog = { ...catalog, options: [...catalog.options, SYNTH] };
  const base = defaultSelection(withSynth, project);
  const selection: Selection = {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: [], reports: [], ci: [], db: ['synth-db'] },
  };
  const resolved = resolve(withSynth, selection);
  return { resolved, tree: generate(resolved, withFiles(templates, SYNTH_FILES), META) };
}

const MAIN = 'src/main/java/com/example/demo';
const TEST = 'src/test/java/com/example/demo';

describe('Database step: module placement', () => {
  it('multi-module: main code goes to framework-db, tests only to db-tests', () => {
    const { tree } = synthetic('multi');
    expect(tree.has(`framework/framework-db/${MAIN}/db/Repo.java`)).toBe(true);
    expect(tree.has(`db-tests/${TEST}/db/RepoTest.java`)).toBe(true);
    const paths = [...tree.keys()];
    expect(paths.filter((p) => p.endsWith('RepoTest.java'))).toEqual([`db-tests/${TEST}/db/RepoTest.java`]);
    expect(paths.filter((p) => p.endsWith('/Repo.java'))).toEqual([`framework/framework-db/${MAIN}/db/Repo.java`]);
    expect(tree.has('framework/framework-db/pom.xml')).toBe(true);
    expect(tree.has('db-tests/pom.xml')).toBe(true);
  });

  it('single-module: both land in the one module', () => {
    const { tree } = synthetic('single');
    expect(tree.has(`${MAIN}/db/Repo.java`)).toBe(true);
    expect(tree.has(`${TEST}/db/RepoTest.java`)).toBe(true);
  });

  it('README lists the DB modules', () => {
    const { tree } = synthetic('multi');
    const readme = tree.get('README.md')!.content as string;
    expect(readme).toContain('DB library: connection pool, repositories, schema');
    expect(readme).toContain('database tests');
  });
});

describe('Database step: defaults stay database-free', () => {
  it('the multi-module default selection generates no framework-db and no db files', () => {
    const base = defaultSelection(catalog, project);
    const resolved = resolve(catalog, { ...base, structure: 'multi' });
    const tree = generate(resolved, templates, META);
    const paths = [...tree.keys()];
    expect(paths.some((p) => p.includes('framework-db') || p.includes('db-tests'))).toBe(false);
    expect(paths.some((p) => /\/db\//.test(p))).toBe(false);
    expect(base.choices['db'] ?? []).toEqual([]);
  });

  it('db step is the tenth step (after api and protocols); the Test data and Configuration steps follow assertions', () => {
    const order = Object.fromEntries(catalog.steps.map((s) => [s.id, s.order]));
    expect(order).toMatchObject({ protocols: 9, db: 10, hardware: 11, assertions: 12, data: 13, config: 14, logging: 15, reports: 16, utilities: 17, tms: 18, nonfunctional: 19, patterns: 20, vcs: 21, ci: 22, quality: 23 });
  });
});

// ---------------------------------------------------------------------------------------------------------------
// JDBC access, HikariCP, relational drivers and the H2 demo database (Task 2)
// ---------------------------------------------------------------------------------------------------------------

const pomXml = (xml: string) =>
  new XMLParser({ isArray: (n) => ['dependency', 'plugin', 'profile'].includes(n) }).parse(xml).project;

const text = (tree: FileTree, path: string): string => {
  const entry = tree.get(path);
  if (!entry) throw new Error(`missing ${path}; have:\n${[...tree.keys()].join('\n')}`);
  if (typeof entry.content !== 'string') throw new Error(`${path} is binary`);
  return entry.content;
};

/** Database-only selection (no web, no api) with the catalog defaults for the rest. */
function dbTree(
  structure: 'single' | 'multi',
  db: string[],
  extra: Record<string, string[]> = {},
  over: Partial<ProjectInfo> = {},
): { resolved: ResolvedProject; tree: FileTree } {
  const base = defaultSelection(catalog, { ...project, ...over });
  const selection: Selection = {
    ...base,
    structure,
    choices: { ...base.choices, web: [], api: [], db, ...extra },
  };
  const resolved = resolve(catalog, selection);
  return { resolved, tree: generate(resolved, templates, META) };
}

describe('JDBC, single module (JUnit 6)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('single', ['jdbc']).tree;
  });

  it('generates the repository, the DB library classes, the schema and the smoke test', () => {
    for (const path of [
      `${MAIN}/db/DbConfig.java`,
      `${MAIN}/db/DataSources.java`,
      `${MAIN}/db/DemoDatabase.java`,
      `${MAIN}/db/models/DbUser.java`,
      `${MAIN}/db/jdbc/JdbcUserRepository.java`,
      `${TEST}/tests/db/JdbcUserSmokeTest.java`,
      'src/main/resources/db/schema.sql',
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
  });

  it('dev uses the H2 demo database', () => {
    const dev = text(tree, 'src/main/resources/config/dev.properties');
    expect(dev).toContain('db.url=jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1');
    expect(dev).toMatch(/^db\.user=sa$/m);
    expect(dev).toMatch(/^db\.password=$/m);
  });

  it('stage has empty values and names the environment variables, with no password value', () => {
    const stage = text(tree, 'src/main/resources/config/stage.properties');
    expect(stage).toMatch(/^db\.url=$/m);
    expect(stage).toMatch(/^db\.user=$/m);
    expect(stage).toMatch(/^db\.password=$/m);
    expect(stage).not.toMatch(/^db\.password=\S/m);
    for (const name of ['DB_URL', 'DB_USER', 'DB_PASSWORD']) expect(stage).toContain(name);
  });

  it('.env.example lists the three keys, empty; Config has the accessors', () => {
    const env = text(tree, '.env.example');
    for (const key of ['DB_URL', 'DB_USER', 'DB_PASSWORD']) expect(env).toMatch(new RegExp(`^${key}=$`, 'm'));
    const config = text(tree, `${MAIN}/core/config/Config.java`);
    for (const accessor of ['dbUrl()', 'dbUser()', 'dbPassword()']) expect(config).toContain(accessor);
  });

  it('the smoke test is tagged for JUnit and the repository holds the SQL', () => {
    const smoke = text(tree, `${TEST}/tests/db/JdbcUserSmokeTest.java`);
    expect(smoke).toContain('@Tag("smoke")');
    expect(smoke).not.toContain('SELECT');
    expect(text(tree, `${MAIN}/db/jdbc/JdbcUserRepository.java`)).toContain('SELECT');
    expect(text(tree, 'src/main/resources/db/schema.sql')).toContain("'demo-user'");
  });

  it('the POM has HikariCP, postgresql and h2, each with a version in dependencyManagement', () => {
    const pom = pomXml(text(tree, 'pom.xml'));
    const direct = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string; version?: string }[];
    for (const artifactId of ['HikariCP', 'postgresql', 'h2']) {
      expect(direct, artifactId).toContain(artifactId);
      expect(managed.find((d) => d.artifactId === artifactId)?.version, artifactId).toBeTruthy();
    }
  });
});

describe('JDBC with TestNG', () => {
  it('uses TestNG groups and no JUnit tag', () => {
    const { tree } = dbTree('single', ['jdbc'], { runner: ['testng'] });
    const smoke = text(tree, `${TEST}/tests/db/JdbcUserSmokeTest.java`);
    expect(smoke).toContain('groups = "smoke"');
    expect(smoke).not.toContain('org.junit');
  });
});

describe('JDBC without examples (includeExamples: false)', () => {
  it('keeps the connection classes and drops the demo schema, repository and smoke test', () => {
    const { tree } = dbTree('single', ['jdbc'], {}, { includeExamples: false });
    expect(tree.has(`${TEST}/tests/db/JdbcUserSmokeTest.java`)).toBe(false);
    expect(tree.has(`${MAIN}/db/DbConfig.java`)).toBe(true);
    expect(tree.has(`${MAIN}/db/DataSources.java`)).toBe(true);
    for (const path of [`${MAIN}/db/jdbc/JdbcUserRepository.java`, `${MAIN}/db/DemoDatabase.java`, `${MAIN}/db/models/DbUser.java`, 'src/main/resources/db/schema.sql']) {
      expect(tree.has(path), path).toBe(false);
    }
  });
});

describe('JDBC, multi-module (TestNG, MySQL, SQLite)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('multi', ['jdbc', 'mysql', 'sqlite'], { runner: ['testng'] }).tree;
  });

  it('puts the library in framework-db and the smoke test only in db-tests', () => {
    const all = [...tree.keys()];
    expect(all.filter((p) => p.endsWith('JdbcUserSmokeTest.java'))).toEqual([
      `db-tests/${TEST}/tests/db/JdbcUserSmokeTest.java`,
    ]);
    expect(all.filter((p) => p.endsWith('JdbcUserRepository.java'))).toEqual([
      `framework/framework-db/${MAIN}/db/jdbc/JdbcUserRepository.java`,
    ]);
    expect(tree.has('framework/framework-db/src/main/resources/db/schema.sql')).toBe(true);
  });

  it('framework-db declares the chosen drivers and H2 but not PostgreSQL', () => {
    const pom = pomXml(text(tree, 'framework/framework-db/pom.xml'));
    const ids = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(ids).toEqual(expect.arrayContaining(['HikariCP', 'h2', 'mysql-connector-j', 'sqlite-jdbc']));
    expect(ids).not.toContain('postgresql');
  });
});

describe('relationalDb flag', () => {
  const dbKeys = (tree: FileTree) => {
    const dev = text(tree, 'src/main/resources/config/dev.properties');
    const config = text(tree, `${MAIN}/core/config/Config.java`);
    return {
      props: /^db\.url=/m.test(dev),
      accessors: config.includes('dbUrl()'),
      env: /^DB_URL=/m.test(text(tree, '.env.example')),
    };
  };

  it('is true with jdbc: properties, accessors and .env.example keys are present', () => {
    expect(dbKeys(dbTree('single', ['jdbc']).tree)).toEqual({ props: true, accessors: true, env: true });
  });

  it('is false with no database: no DB keys anywhere', () => {
    expect(dbKeys(dbTree('single', []).tree)).toEqual({ props: false, accessors: false, env: false });
  });

  it('is false with a database option that is not an access library (synthetic option, no jdbc)', () => {
    expect(dbKeys(synthetic('single').tree)).toEqual({ props: false, accessors: false, env: false });
  });

  it('a driver alone is not a valid selection, so it never reaches the flags', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = {
      ...base,
      structure: 'single',
      choices: { ...base.choices, web: [], api: [], db: ['postgresql'] },
    };
    expect(validateSelection(catalog, selection).map((i) => [i.code, i.optionId])).toContainEqual([
      'SELECTED_DISABLED',
      'postgresql',
    ]);
    expect(() => resolve(catalog, selection)).toThrow("SELECTED_DISABLED(postgresql)");
  });
});

describe('JDBC alongside web and api (multi-module)', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('multi', ['jdbc'], { web: ['selenium'], api: ['rest-assured'], runner: ['testng'] }).tree;
  });

  it('has e2e-tests, which does not depend on framework-db', () => {
    const e2e = pomXml(text(tree, 'tests/e2e-tests/pom.xml'));
    const ids = (e2e.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(ids.some((i) => i.endsWith('framework-db'))).toBe(false);
    expect(ids.some((i) => i.endsWith('framework-ui'))).toBe(true);
    expect(ids.some((i) => i.endsWith('framework-api'))).toBe(true);
  });

  it('puts the DB smoke test only in db-tests', () => {
    const smokes = [...tree.keys()].filter((p) => p.endsWith('JdbcUserSmokeTest.java'));
    expect(smokes).toHaveLength(1);
    expect(smokes[0]).toContain('db-tests/');
  });
});

describe('demo database in the default environment', () => {
  it('qa as the default environment gets the H2 URL, stage stays empty', () => {
    const { tree } = dbTree('single', ['jdbc'], {}, { environments: ['qa', 'stage'] });
    expect(text(tree, 'src/main/resources/config/qa.properties')).toContain('db.url=jdbc:h2:mem:demo;DB_CLOSE_DELAY=-1');
    const stage = text(tree, 'src/main/resources/config/stage.properties');
    expect(stage).toMatch(/^db\.url=$/m);
    expect(stage).not.toContain('h2');
    expect(stage).toContain('DB_URL');
  });

  it('with dev first, dev has the H2 URL and the second environment is empty', () => {
    const { tree } = dbTree('single', ['jdbc'], {}, { environments: ['dev', 'prod'] });
    expect(text(tree, 'src/main/resources/config/dev.properties')).toContain('jdbc:h2:mem:demo');
    expect(text(tree, 'src/main/resources/config/prod.properties')).toMatch(/^db\.url=$/m);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Spring JdbcTemplate, Jdbi and MyBatis (Task 3)
// ---------------------------------------------------------------------------------------------------------------

const ACCESS = [
  { id: 'spring-jdbc', cls: 'SpringJdbc', pkg: 'springjdbc', artifactId: 'spring-jdbc', groupId: 'org.springframework', version: '7.1.0' },
  { id: 'jdbi', cls: 'Jdbi', pkg: 'jdbi', artifactId: 'jdbi3-core', groupId: 'org.jdbi', version: '3.55.0' },
  { id: 'mybatis', cls: 'MyBatis', pkg: 'mybatis', artifactId: 'mybatis', groupId: 'org.mybatis', version: '3.6.0' },
] as const;

describe.each(ACCESS)('$id access library', ({ id, cls, pkg, artifactId, groupId, version }) => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('single', [id]).tree;
  });

  it('emits its repository and smoke test, and no JDBC repository', () => {
    expect(tree.has(`${MAIN}/db/${pkg}/${cls}UserRepository.java`)).toBe(true);
    expect(tree.has(`${TEST}/tests/db/${cls}UserSmokeTest.java`)).toBe(true);
    expect(tree.has(`${MAIN}/db/DataSources.java`)).toBe(true);
    expect([...tree.keys()].some((p) => /\/(Jdbc)UserRepository|\/(Jdbc)UserSmokeTest/.test(p))).toBe(false);
  });

  it('auto-includes HikariCP, H2 and PostgreSQL and gets the demo database keys without jdbc', () => {
    const pom = pomXml(text(tree, 'pom.xml'));
    const direct = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(direct).toEqual(expect.arrayContaining([artifactId, 'HikariCP', 'h2', 'postgresql']));
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string; groupId: string; version?: string }[];
    expect(managed.find((d) => d.artifactId === artifactId)).toMatchObject({ groupId, version: `\${${id}.version}` });
    expect(pom.properties[`${id}.version`]).toBe(version);
    expect(text(tree, 'src/main/resources/config/dev.properties')).toContain('db.url=jdbc:h2:mem:demo');
    expect(text(tree, `${MAIN}/core/config/Config.java`)).toContain('dbUrl()');
  });

  it('the repository holds the SQL and the smoke test only asserts', () => {
    // MyBatis keeps its SQL in the annotated mapper next to the repository.
    const sqlFile = id === 'mybatis' ? 'UserMapper' : `${cls}UserRepository`;
    expect(text(tree, `${MAIN}/db/${pkg}/${sqlFile}.java`)).toContain('SELECT');
    const smoke = text(tree, `${TEST}/tests/db/${cls}UserSmokeTest.java`);
    expect(smoke).not.toContain('SELECT');
    expect(smoke).toContain('@Tag("smoke")');
  });

  it('with TestNG the smoke test uses groups and no JUnit', () => {
    const smoke = text(dbTree('single', [id], { runner: ['testng'] }).tree, `${TEST}/tests/db/${cls}UserSmokeTest.java`);
    expect(smoke).toContain('groups = "smoke"');
    expect(smoke).not.toContain('org.junit');
  });

  it('without examples only the connection classes remain', () => {
    const t = dbTree('single', [id], {}, { includeExamples: false }).tree;
    expect(t.has(`${MAIN}/db/${pkg}/${cls}UserRepository.java`)).toBe(false);
    expect(t.has(`${TEST}/tests/db/${cls}UserSmokeTest.java`)).toBe(false);
    expect(t.has(`${MAIN}/db/DataSources.java`)).toBe(true);
  });
});

describe('all three access libraries together (multi-module)', () => {
  it('emits each repository once in framework-db and each smoke test once in db-tests', () => {
    const { tree } = dbTree('multi', ['spring-jdbc', 'jdbi', 'mybatis', 'mariadb']);
    for (const { cls, pkg } of ACCESS) {
      expect([...tree.keys()].filter((p) => p.endsWith(`${cls}UserRepository.java`))).toEqual([
        `framework/framework-db/${MAIN}/db/${pkg}/${cls}UserRepository.java`,
      ]);
      expect([...tree.keys()].filter((p) => p.endsWith(`${cls}UserSmokeTest.java`))).toEqual([
        `db-tests/${TEST}/tests/db/${cls}UserSmokeTest.java`,
      ]);
    }
    expect([...tree.keys()].some((p) => /\/JdbcUserRepository/.test(p))).toBe(false);
  });
});

describe('relational drivers accept any access library', () => {
  it.each(['postgresql', 'mysql', 'mariadb', 'oracle', 'mssql', 'sqlite', 'h2'])('%s requires one of jdbc, spring-jdbc, jdbi, mybatis, hibernate', (id) => {
    const driver = catalog.options.find((o) => o.id === id)!;
    const constraint = driver.constraints?.find((c) => c.type === 'requiresAnyOf');
    expect(constraint && 'options' in constraint ? constraint.options : []).toEqual(['jdbc', 'spring-jdbc', 'jdbi', 'mybatis', 'hibernate']);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Hibernate ORM (Task 4)
// ---------------------------------------------------------------------------------------------------------------

describe('hibernate access library', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('single', ['hibernate']).tree;
  });

  it('emits the entity, the session factory, the repository and the smoke test, and no JDBC repository', () => {
    for (const path of [
      `${MAIN}/db/hibernate/UserEntity.java`,
      `${MAIN}/db/hibernate/HibernateSessions.java`,
      `${MAIN}/db/hibernate/HibernateUserRepository.java`,
      `${TEST}/tests/db/HibernateUserSmokeTest.java`,
      `${MAIN}/db/DataSources.java`,
    ]) {
      expect(tree.has(path), path).toBe(true);
    }
    expect([...tree.keys()].some((p) => /\/JdbcUserRepository|\/JdbcUserSmokeTest/.test(p))).toBe(false);
  });

  it('declares hibernate-core 7.4.17.Final and auto-includes HikariCP, H2 and PostgreSQL', () => {
    const pom = pomXml(text(tree, 'pom.xml'));
    const direct = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(direct).toEqual(expect.arrayContaining(['hibernate-core', 'HikariCP', 'h2', 'postgresql']));
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string; groupId: string; version?: string }[];
    expect(managed.find((d) => d.artifactId === 'hibernate-core')).toMatchObject({
      groupId: 'org.hibernate.orm',
      version: '${hibernate.version}',
    });
    expect(pom.properties['hibernate.version']).toBe('7.4.17.Final');
    expect(text(tree, 'src/main/resources/config/dev.properties')).toContain('db.url=jdbc:h2:mem:demo');
  });

  it('pins jboss-logging as managed only (never a direct dependency)', () => {
    const pom = pomXml(text(tree, 'pom.xml'));
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string; groupId: string }[];
    expect(managed.some((d) => d.groupId === 'org.jboss.logging' && d.artifactId === 'jboss-logging')).toBe(true);
    const direct = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(direct).not.toContain('jboss-logging');
  });

  it('the entity maps the users table and the session factory leaves the dialect to auto-detection', () => {
    const entity = text(tree, `${MAIN}/db/hibernate/UserEntity.java`);
    expect(entity).toContain('@Entity');
    expect(entity).toContain('@Table(name = "users")');
    expect(entity).toContain('display_name');
    const sessions = text(tree, `${MAIN}/db/hibernate/HibernateSessions.java`);
    expect(sessions).toContain('hbm2ddl.auto');
    expect(sessions).not.toMatch(/hibernate\.dialect/);
  });

  it('the repository holds the query and the smoke test only asserts', () => {
    expect(text(tree, `${MAIN}/db/hibernate/HibernateUserRepository.java`)).toContain('from UserEntity');
    const smoke = text(tree, `${TEST}/tests/db/HibernateUserSmokeTest.java`);
    expect(smoke).not.toContain('from UserEntity');
    expect(smoke).toContain('@Tag("smoke")');
  });

  it('with TestNG the smoke test uses groups and no JUnit', () => {
    const smoke = text(dbTree('single', ['hibernate'], { runner: ['testng'] }).tree, `${TEST}/tests/db/HibernateUserSmokeTest.java`);
    expect(smoke).toContain('groups = "smoke"');
    expect(smoke).not.toContain('org.junit');
  });

  it('without examples only the connection classes remain', () => {
    const t = dbTree('single', ['hibernate'], {}, { includeExamples: false }).tree;
    expect(t.has(`${MAIN}/db/hibernate/HibernateUserRepository.java`)).toBe(false);
    expect(t.has(`${MAIN}/db/hibernate/UserEntity.java`)).toBe(false);
    expect(t.has(`${TEST}/tests/db/HibernateUserSmokeTest.java`)).toBe(false);
    expect(t.has(`${MAIN}/db/DataSources.java`)).toBe(true);
    expect(text(t, `${MAIN}/db/hibernate/HibernateSessions.java`)).not.toContain('UserEntity.class');
  });

  it('offers the 7.4 line as current and 6.6 as previous, both on .Final releases', () => {
    const hibernate = catalog.options.find((o) => o.id === 'hibernate')!;
    expect(hibernate.versions.map((v) => [v.label, v.version])).toEqual([
      ['current', '7.4.17.Final'],
      ['previous', '6.6.59.Final'],
    ]);
    expect(hibernate.details.en).toContain('LGPL-2.1');
    expect(hibernate.details.en).toContain('Apache-2.0');
  });

  it('hibernate with sqlite is enabled with the community-dialects warning, not disabled', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, choices: { ...base.choices, web: [], api: [], db: ['hibernate', 'sqlite'] } };
    const state = evaluate(catalog, selection)['hibernate'];
    expect(state?.state).toBe('enabled');
    if (state?.state !== 'enabled') throw new Error('unreachable');
    expect(state.warnings).toHaveLength(1);
    expect(state.warnings[0]?.en).toContain('hibernate-community-dialects');
    expect(state.warnings[0]?.uk).toContain('hibernate-community-dialects');
    const without: Selection = { ...selection, choices: { ...selection.choices, db: ['hibernate', 'postgresql'] } };
    expect(evaluate(catalog, without)['hibernate']).toEqual({ state: 'enabled', warnings: [] });
  });

  it('is generated together with another access library in one multi-module project', () => {
    const { tree: t } = dbTree('multi', ['jdbi', 'hibernate', 'mariadb']);
    expect([...t.keys()].filter((p) => p.endsWith('HibernateUserRepository.java'))).toEqual([
      `framework/framework-db/${MAIN}/db/hibernate/HibernateUserRepository.java`,
    ]);
    expect([...t.keys()].filter((p) => p.endsWith('HibernateUserSmokeTest.java'))).toEqual([
      `db-tests/${TEST}/tests/db/HibernateUserSmokeTest.java`,
    ]);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Flyway and Liquibase migrations (Task 5)
// ---------------------------------------------------------------------------------------------------------------

describe('Flyway migrations', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('single', ['jdbc', 'flyway']).tree;
  });

  it('generates V1__users.sql and Migrations, and no schema.sql', () => {
    expect(tree.has('src/main/resources/db/migration/V1__users.sql')).toBe(true);
    expect(tree.has('src/main/resources/db/schema.sql')).toBe(false);
    expect(tree.has(`${MAIN}/db/Migrations.java`)).toBe(true);
    expect(text(tree, `${MAIN}/db/Migrations.java`)).toContain('Flyway.configure()');
  });

  it('the migration has the users table and the seed row, in portable SQL', () => {
    const sql = text(tree, 'src/main/resources/db/migration/V1__users.sql');
    expect(sql).toContain('CREATE TABLE users');
    expect(sql).not.toContain('IF NOT EXISTS');
    expect(sql).not.toContain('MERGE');
    expect(sql).toContain('INSERT INTO users');
    expect(sql).toContain("'demo-user'");
  });

  it('DemoDatabase migrates an embedded H2 only, and any other database only with db.migrate=true (plan z1, finding 3)', () => {
    const demo = text(tree, `${MAIN}/db/DemoDatabase.java`);
    expect(demo).not.toContain('schema.sql');
    // The guard: the URL of the connection decides, the opt-in comes from the configuration (db.migrate, DB_MIGRATE).
    expect(demo).toContain('return optIn || url.startsWith(H2_URL_PREFIX) && !server;');
    // An H2 server is a shared database like any other.
    expect(demo).toContain('url.startsWith(H2_URL_PREFIX + "tcp:") || url.startsWith(H2_URL_PREFIX + "ssl:")');
    expect(demo).toContain('if (migrates(url, ConfigLoader.getBoolean(OPT_IN_KEY, false))) {\n            Migrations.migrate(dataSource);');
    expect(demo).toContain('private static final String OPT_IN_KEY = "db.migrate";');
    expect(demo.match(/Migrations\.migrate\(dataSource\)/g)).toHaveLength(1);
    // Off: a warning that names the database without its password and says how to opt in; nothing is changed.
    expect(demo).toContain('DbConfig.maskUrl(url)');
    expect(demo).toContain('DB_MIGRATE=true');
    expect(demo).not.toMatch(/for every database URL/);
  });

  it('the migration, the changelog and schema.sql use SMALLINT and no BOOLEAN or TRUE', () => {
    const sql = text(tree, 'src/main/resources/db/migration/V1__users.sql');
    expect(sql).toContain('SMALLINT');
    expect(sql).toContain('INTEGER NOT NULL PRIMARY KEY');
    expect(sql).not.toMatch(/BOOLEAN|TRUE|BIGINT/);
    const schema = text(dbTree('single', ['jdbc']).tree, 'src/main/resources/db/schema.sql');
    expect(schema).toContain('SMALLINT');
    expect(schema).not.toMatch(/BOOLEAN|TRUE|BIGINT/);
    const changelog = text(dbTree('single', ['jdbc', 'liquibase']).tree, 'src/main/resources/db/changelog/db.changelog-master.yaml');
    expect(changelog).toContain('type: smallint');
    expect(changelog).not.toMatch(/boolean/i);
  });

  it('flyway with mssql, and with mssql plus postgresql, resolves the matching modules', () => {
    const directOf = (db: string[]) =>
      (pomXml(text(dbTree('single', db).tree, 'pom.xml')).dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    const mssql = directOf(['jdbc', 'flyway', 'mssql']);
    expect(mssql).toEqual(expect.arrayContaining(['flyway-sqlserver', 'mssql-jdbc']));
    expect(mssql).not.toContain('flyway-database-postgresql');
    const both = directOf(['jdbc', 'flyway', 'mssql', 'postgresql']);
    expect(both).toEqual(expect.arrayContaining(['flyway-sqlserver', 'flyway-database-postgresql']));
    expect(directOf(['jdbc', 'flyway', 'oracle'])).toEqual(expect.arrayContaining(['flyway-database-oracle', 'ojdbc17']));
  });

  it('multi-module: the migration and Migrations land in framework-db', () => {
    const t = dbTree('multi', ['jdbi', 'flyway', 'mariadb']).tree;
    expect(t.has(`framework/framework-db/${MAIN}/db/Migrations.java`)).toBe(true);
    expect(t.has('framework/framework-db/src/main/resources/db/migration/V1__users.sql')).toBe(true);
    expect([...t.keys()].filter((p) => p.endsWith('V1__users.sql'))).toHaveLength(1);
  });

  it('the README says only an embedded H2 is migrated without db.migrate=true and schema.sql is not generated', () => {
    const readme = text(tree, 'README.md');
    expect(readme).toContain('V1__users.sql');
    expect(readme).not.toContain('for every database URL');
    expect(readme).toContain('only for an embedded H2 database (in memory or a file)');
    expect(readme).toContain('an H2 server (`jdbc:h2:tcp:`)');
    expect(readme).toContain('`db.migrate=true` (`-Ddb.migrate=true` or the environment variable `DB_MIGRATE=true`)');
    // What to do when the tests fail on a database without the schema.
    expect(readme).toContain('If the example tests then fail because the `users` table does not exist');
    expect(readme).toContain('or go back to the H2 demo database: the default environment without your `DB_URL`');
    expect(readme).toContain('`db/schema.sql` is not generated');
  });

  it('without a migration tool schema.sql stays and there is no Migrations class', () => {
    const t = dbTree('single', ['jdbc']).tree;
    expect(t.has('src/main/resources/db/schema.sql')).toBe(true);
    expect(t.has(`${MAIN}/db/Migrations.java`)).toBe(false);
  });

  it('declares flyway-core 13.13.0 (current) and 12.11.0 (previous)', () => {
    const flyway = catalog.options.find((o) => o.id === 'flyway')!;
    expect(flyway.versions.map((v) => [v.label, v.version])).toEqual([
      ['current', '13.13.0'],
      ['previous', '12.11.0'],
    ]);
    const pom = pomXml(text(tree, 'pom.xml'));
    expect(pom.properties['flyway.version']).toBe('13.13.0');
  });

  it('every smoke test applies the schema twice before querying (idempotency)', () => {
    const smoke = text(tree, `${TEST}/tests/db/JdbcUserSmokeTest.java`);
    expect(smoke.match(/DemoDatabase\.ensureSchema\(/g)).toHaveLength(2);
  });

  it('flyway-postgresql comes with PostgreSQL, flyway-mysql with MySQL and MariaDB, the others by driver', () => {
    const directOf = (db: string[]) =>
      (pomXml(text(dbTree('single', db).tree, 'pom.xml')).dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(directOf(['jdbc', 'flyway'])).toContain('flyway-database-postgresql');
    expect(directOf(['jdbc', 'flyway'])).not.toContain('flyway-mysql');
    expect(directOf(['jdbc', 'flyway', 'mariadb'])).toContain('flyway-mysql');
    expect(directOf(['jdbc', 'flyway', 'mysql'])).toContain('flyway-mysql');
    expect(directOf(['jdbc', 'flyway', 'mssql'])).toContain('flyway-sqlserver');
    expect(directOf(['jdbc', 'flyway', 'oracle'])).toContain('flyway-database-oracle');
    expect(directOf(['jdbc', 'flyway', 'mariadb'])).not.toContain('flyway-database-postgresql');
  });

  it('the hidden flyway-* options mirror the flyway variants', () => {
    const flyway = catalog.options.find((o) => o.id === 'flyway')!;
    for (const id of ['flyway-postgresql', 'flyway-mysql', 'flyway-sqlserver', 'flyway-oracle']) {
      const o = catalog.options.find((x) => x.id === id)!;
      expect(o.status, id).toBe('hidden');
      expect(o.versions.map((v) => [v.label, v.version]), id).toEqual(flyway.versions.map((v) => [v.label, v.version]));
    }
  });

  it('flyway together with liquibase is a conflict', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['jdbc', 'flyway', 'liquibase'] } };
    expect(validateSelection(catalog, selection).length).toBeGreaterThan(0);
    const only: Selection = { ...selection, choices: { ...selection.choices, db: ['jdbc', 'flyway'] } };
    expect(evaluate(catalog, only)['liquibase']?.state).toBe('disabled');
  });

  it('flyway needs an access library', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['flyway'] } };
    expect(validateSelection(catalog, selection).map((i) => [i.code, i.optionId])).toContainEqual(['SELECTED_DISABLED', 'flyway']);
  });
});

describe('Liquibase migrations', () => {
  let tree: FileTree;
  beforeAll(() => {
    tree = dbTree('single', ['jdbi', 'liquibase', 'mariadb'], { runner: ['testng'] }).tree;
  });

  it('generates the changelog and Migrations with CommandScope, and no schema.sql', () => {
    expect(tree.has('src/main/resources/db/changelog/db.changelog-master.yaml')).toBe(true);
    expect(tree.has('src/main/resources/db/schema.sql')).toBe(false);
    const migrations = text(tree, `${MAIN}/db/Migrations.java`);
    expect(migrations).toContain('CommandScope("update")');
    expect(migrations).toContain('db/changelog/db.changelog-master.yaml');
    const changelog = text(tree, 'src/main/resources/db/changelog/db.changelog-master.yaml');
    expect(changelog).toContain('createTable');
    expect(changelog).toContain('demo-user');
    expect(text(tree, `${MAIN}/db/DemoDatabase.java`)).toContain('Migrations.migrate(dataSource)');
  });

  it('is FSL-1.1-ALv2, restrictive, and names 4.33.0 as the Apache-2.0 previous variant', () => {
    const liquibase = catalog.options.find((o) => o.id === 'liquibase')!;
    expect(liquibase.license.spdx).toBe('FSL-1.1-ALv2');
    expect(liquibase.license.restrictive).toBe(true);
    expect(liquibase.versions.map((v) => [v.label, v.version])).toEqual([
      ['current', '5.0.4'],
      ['previous', '4.33.0'],
    ]);
    expect(liquibase.details.en).toContain('4.33.0');
    expect(liquibase.details.en).toContain('Apache-2.0');
  });

  it('pins commons-lang3, commons-collections4 and commons-text as managed only', () => {
    const pom = pomXml(text(tree, 'pom.xml'));
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string; version: string }[];
    expect(Object.fromEntries(['commons-lang3', 'commons-collections4', 'commons-text'].map((a) => [a, pom.properties[`${a}.version`]]))).toEqual({
      'commons-lang3': '3.22.0',
      'commons-collections4': '4.6.0',
      'commons-text': '1.15.0',
    });
    for (const a of ['commons-lang3', 'commons-collections4', 'commons-text']) {
      expect(managed.some((d) => d.artifactId === a), a).toBe(true);
    }
    const direct = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(direct).not.toContain('commons-text');
  });

  it('applies the schema twice in the smoke test', () => {
    const smoke = text(tree, `${TEST}/tests/db/JdbiUserSmokeTest.java`);
    expect(smoke.match(/DemoDatabase\.ensureSchema\(/g)).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Testcontainers and the docker profile (Task 6)
// ---------------------------------------------------------------------------------------------------------------

describe('Testcontainers', () => {
  const MODULES = ['postgresql', 'mysql', 'mariadb', 'oracle', 'mssql'] as const;
  const directOf = (tree: FileTree): string[] =>
    (pomXml(text(tree, 'pom.xml')).dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);

  type Cfg = Record<string, unknown>;
  const profileConfig = (xml: string, id: string): Cfg | undefined => {
    const profiles = pomXml(xml).profiles.profile as { id: string; build?: { pluginManagement: { plugins: { plugin: { configuration: Cfg }[] } } } }[];
    return profiles.find((p) => p.id === id)?.build?.pluginManagement.plugins.plugin[0]?.configuration;
  };

  it('testcontainers alone is disabled; it needs a relational driver', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['testcontainers'] } };
    expect(validateSelection(catalog, selection).map((i) => [i.code, i.optionId])).toContainEqual(['SELECTED_DISABLED', 'testcontainers']);
    expect(evaluate(catalog, selection)['testcontainers']?.state).toBe('disabled');
    const withDriver = evaluate(catalog, { ...selection, choices: { ...selection.choices, db: ['jdbc', 'postgresql'] } });
    expect(withDriver['testcontainers']?.state).not.toBe('disabled');
  });

  it('declares 2.0.5 (current) and 1.21.4 (previous); hidden modules mirror the variants', () => {
    const tc = catalog.options.find((o) => o.id === 'testcontainers')!;
    expect(tc.versions.map((v) => [v.label, v.version])).toEqual([
      ['current', '2.0.5'],
      ['previous', '1.21.4'],
    ]);
    const ids = (o: Option, label: string) => o.versions.find((v) => v.label === label)!.artifacts.map((a) => a.artifactId);
    const expected: Record<string, [string, string]> = {
      postgresql: ['testcontainers-postgresql', 'postgresql'],
      mysql: ['testcontainers-mysql', 'mysql'],
      mariadb: ['testcontainers-mariadb', 'mariadb'],
      oracle: ['testcontainers-oracle-free', 'oracle-free'],
      mssql: ['testcontainers-mssqlserver', 'mssqlserver'],
    };
    for (const m of MODULES) {
      const o = catalog.options.find((x) => x.id === `testcontainers-${m}`)!;
      expect(o.status, m).toBe('hidden');
      expect(o.versions.map((v) => [v.label, v.version]), m).toEqual(tc.versions.map((v) => [v.label, v.version]));
      expect(ids(o, 'current'), m).toEqual([expected[m]![0]]);
      expect(ids(o, 'previous'), m).toEqual([expected[m]![1]]);
    }
  });

  it('adds the core artifact and the module of each selected driver as dependencies, never the BOM', () => {
    const direct = directOf(dbTree('single', ['jdbc', 'postgresql', 'mariadb', 'testcontainers']).tree);
    expect(direct).toEqual(expect.arrayContaining(['testcontainers', 'testcontainers-postgresql', 'testcontainers-mariadb']));
    expect(direct).not.toContain('testcontainers-mysql');
    expect(direct).not.toContain('testcontainers-bom');
  });

  it('the 1.x line uses the module ids without the prefix', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['jdbc', 'postgresql', 'testcontainers'] } };
    const resolved = resolve(catalog, selection, { testcontainers: 'previous', 'testcontainers-postgresql': 'previous' });
    const direct = directOf(generate(resolved, templates, META));
    expect(direct).toEqual(expect.arrayContaining(['testcontainers', 'postgresql']));
    expect(direct).not.toContain('testcontainers-postgresql');
  });

  it('pins slf4j-api in dependencyManagement without declaring it (Testcontainers 2.x brings 1.7.36, Hikari 2.0.17)', () => {
    const pom = pomXml(text(dbTree('single', ['jdbc', 'postgresql', 'testcontainers'], { logging: [] }).tree, 'pom.xml'));
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string }[];
    expect(managed.some((d) => d.artifactId === 'slf4j-api')).toBe(true);
    const direct = (pom.dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);
    expect(direct).not.toContain('slf4j-api');
  });

  describe('JUnit 6, single module', () => {
    let tree: FileTree;
    beforeAll(() => {
      tree = dbTree('single', ['jdbc', 'postgresql', 'testcontainers']).tree;
    });

    it('PostgresqlContainerTest is tagged docker, guards on Docker and has no smoke tag', () => {
      const t = text(tree, `${TEST}/tests/db/docker/PostgresqlContainerTest.java`);
      expect(t).toContain('@Tag("docker")');
      expect(t).not.toContain('@Tag("smoke")');
      expect(t).toContain('DockerClientFactory.instance().isDockerAvailable()');
      expect(t).toContain('Assumptions.assumeTrue(');
      expect(t).toContain('"Docker is not available"');
      expect(t).toContain('JdbcUserRepository');
      expect(t).not.toContain('org.testcontainers.junit');
    });

    it('only the selected driver gets a container test', () => {
      expect([...tree.keys()].filter((p) => p.endsWith('ContainerTest.java'))).toEqual([
        `${TEST}/tests/db/docker/PostgresqlContainerTest.java`,
      ]);
    });

    it('without migrations the schema comes from a portable test resource', () => {
      const sql = text(tree, 'src/test/resources/db/container-schema.sql');
      expect(sql).toContain('CREATE TABLE users');
      expect(sql).toContain("'demo-user'");
      expect(sql).not.toMatch(/MERGE|IF NOT EXISTS|BOOLEAN/);
    });

    it('the POM has the docker profile (groups docker); smoke keeps groups smoke; the default run excludes docker', () => {
      const xml = text(tree, 'pom.xml');
      expect(profileConfig(xml, 'docker')?.['groups']).toBe('docker');
      expect(profileConfig(xml, 'smoke')?.['groups']).toBe('smoke');
      expect(xml.match(/<excludedGroups>docker<\/excludedGroups>/g)).toHaveLength(1);
      // The docker profile lifts the exclusion again.
      expect(profileConfig(xml, 'docker')).toHaveProperty('excludedGroups');
      expect(profileConfig(xml, 'docker')?.['excludedGroups']).toBe('');
      // Maven merges an empty element with the inherited value unless it overrides it.
      expect(xml).toContain('<excludedGroups combine.self="override"></excludedGroups>');
    });
  });

  describe('migrations replace the schema resource', () => {
    it('with Flyway the container test migrates the container database', () => {
      const { tree } = dbTree('single', ['jdbc', 'postgresql', 'flyway', 'testcontainers']);
      expect(tree.has('src/test/resources/db/container-schema.sql')).toBe(false);
      expect(text(tree, `${TEST}/tests/db/docker/PostgresqlContainerTest.java`)).toContain('Migrations.migrate(dataSource)');
    });
  });

  describe('TestNG', () => {
    it('uses groups, SkipException and the instance lifecycle', () => {
      const { tree } = dbTree('single', ['jdbc', 'postgresql', 'testcontainers'], { runner: ['testng'] });
      const t = text(tree, `${TEST}/tests/db/docker/PostgresqlContainerTest.java`);
      expect(t).toContain('groups = "docker"');
      expect(t).toContain('throw new SkipException("Docker is not available")');
      expect(t).toContain('@BeforeClass(alwaysRun = true)');
      expect(t).not.toContain('org.junit');
    });
  });

  describe('all five relational drivers, multi-module', () => {
    it('emits one container test per driver, only in db-tests, and uses plain JDBC without jdbc', () => {
      const { tree } = dbTree('multi', ['jdbi', 'postgresql', 'mysql', 'mariadb', 'oracle', 'mssql', 'testcontainers']);
      const names = [...tree.keys()].filter((p) => p.endsWith('ContainerTest.java')).sort();
      expect(names.map((p) => p.split('/').pop())).toEqual([
        'MariadbContainerTest.java',
        'MssqlContainerTest.java',
        'MysqlContainerTest.java',
        'OracleContainerTest.java',
        'PostgresqlContainerTest.java',
      ]);
      expect(names.every((p) => p.startsWith('db-tests/'))).toBe(true);
      const pg = text(tree, names.find((p) => p.endsWith('PostgresqlContainerTest.java'))!);
      expect(pg).not.toContain('JdbcUserRepository');
      expect(pg).toContain('SELECT username FROM users WHERE id = 1');
    });
  });

  it('the SQL Server container test trusts the self-signed certificate of the container (mssql-jdbc 13 encrypts by default)', () => {
    for (const runner of ['junit6', 'testng']) {
      const { tree } = dbTree('single', ['jdbc', 'mssql', 'testcontainers'], { runner: [runner] });
      const t = text(tree, `${TEST}/tests/db/docker/MssqlContainerTest.java`);
      expect(t, runner).toContain(';trustServerCertificate=true');
      expect(t.split('container.getJdbcUrl() + TRUST_SERVER_CERTIFICATE').length - 1, runner).toBe(1);
    }
  });

  it('without examples no container test and no schema resource are generated', () => {
    const { tree } = dbTree('single', ['jdbc', 'postgresql', 'testcontainers'], {}, { includeExamples: false });
    expect([...tree.keys()].some((p) => p.includes('/tests/db/docker/'))).toBe(false);
    expect(tree.has('src/test/resources/db/container-schema.sql')).toBe(false);
  });

  it('a project without Testcontainers has no docker profile and no excludedGroups', () => {
    const xml = text(dbTree('single', ['jdbc']).tree, 'pom.xml');
    expect(xml).not.toContain('<id>docker</id>');
    expect(xml).not.toContain('excludedGroups');
  });
});

// ---------------------------------------------------------------------------------------------------------------
// MongoDB and Redis (Jedis, Lettuce) (Task 7)
// ---------------------------------------------------------------------------------------------------------------

describe('MongoDB and Redis clients', () => {
  const dbKeys = (tree: FileTree, env = 'stage') => {
    const props = text(tree, `src/main/resources/config/${env}.properties`);
    const config = text(tree, `${MAIN}/core/config/Config.java`);
    return {
      mongoProp: /^mongo\.uri=$/m.test(props),
      redisProp: /^redis\.uri=$/m.test(props),
      mongoAccessor: config.includes('mongoUri()'),
      redisAccessor: config.includes('redisUri()'),
      mongoEnv: /^MONGO_URI=$/m.test(text(tree, '.env.example')),
      redisEnv: /^REDIS_URI=$/m.test(text(tree, '.env.example')),
      relational: /^db\.url=/m.test(props),
    };
  };
  const artifactIds = (tree: FileTree): string[] =>
    (pomXml(text(tree, 'pom.xml')).dependencies.dependency as { artifactId: string }[]).map((d) => d.artifactId);

  it('mongodb: factory, mongo.uri, accessor and MONGO_URI; nothing relational', () => {
    const { tree } = dbTree('single', ['mongodb']);
    expect(dbKeys(tree)).toEqual({
      mongoProp: true, redisProp: false, mongoAccessor: true, redisAccessor: false, mongoEnv: true, redisEnv: false, relational: false,
    });
    expect(text(tree, `${MAIN}/db/mongo/MongoClients.java`)).toContain('MongoClient');
    expect(tree.has(`${MAIN}/db/DbConfig.java`)).toBe(false);
    expect([...tree.keys()].some((p) => p.endsWith('SmokeTest.java') && p.includes('/db/'))).toBe(false);
    const dev = text(tree, 'src/main/resources/config/dev.properties');
    expect(dev).toMatch(/^mongo\.uri=$/m);
    expect(dev).toContain('MONGO_URI');
    const ids = artifactIds(tree);
    expect(ids).toContain('mongodb-driver-sync');
    expect(ids).not.toContain('HikariCP');
    expect(ids).not.toContain('h2');
  });

  it('jedis 8: RedisClient factory (JedisPooled is gone in 8), redis.uri, accessor and REDIS_URI', () => {
    const { tree } = dbTree('single', ['jedis']);
    expect(dbKeys(tree)).toMatchObject({ redisProp: true, redisAccessor: true, redisEnv: true, mongoProp: false });
    const factory = text(tree, `${MAIN}/db/redis/RedisClients.java`);
    expect(factory).toContain('import redis.clients.jedis.RedisClient;');
    expect(factory).toContain('RedisClient.create(URI.create(uri))');
    expect(factory).not.toContain('JedisPooled');
    expect(factory).not.toContain('lettuce');
    expect(text(tree, 'src/main/resources/config/dev.properties')).toContain('REDIS_URI');
  });

  it('jedis 7 (previous): JedisPooled factory', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['jedis', 'testcontainers'] } };
    const tree = generate(resolve(catalog, selection, { jedis: 'previous' }), templates, META);
    const factory = text(tree, `${MAIN}/db/redis/RedisClients.java`);
    expect(factory).toContain('import redis.clients.jedis.JedisPooled;');
    expect(factory).toContain('new JedisPooled(URI.create(uri))');
    expect(factory).not.toContain('jedis.RedisClient');
    const test = text(tree, `${TEST}/tests/db/docker/RedisContainerTest.java`);
    expect(test).toContain('JedisPooled redis');
    expect(text(tree, 'README.md')).toContain('JedisPooled redis = RedisClients.fromConfig()');
  });

  it('lettuce: RedisClient factory', () => {
    const { tree } = dbTree('single', ['lettuce']);
    const factory = text(tree, `${MAIN}/db/redis/RedisClients.java`);
    expect(factory).toContain('io.lettuce.core.RedisClient');
    expect(factory).not.toContain('JedisPooled');
    expect(dbKeys(tree)).toMatchObject({ redisProp: true, redisAccessor: true, redisEnv: true });
  });

  it('jedis and lettuce are a conflict; each disables the other', () => {
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['jedis', 'lettuce'] } };
    expect(validateSelection(catalog, selection).length).toBeGreaterThan(0);
    const only: Selection = { ...selection, choices: { ...selection.choices, db: ['jedis'] } };
    const state = evaluate(catalog, only)['lettuce'];
    expect(state?.state).toBe('disabled');
    expect(JSON.stringify(state)).toContain('jedis');
  });

  it('jdbc with lettuce: relational and Redis keys side by side', () => {
    const { tree } = dbTree('single', ['jdbc', 'lettuce']);
    expect(dbKeys(tree)).toMatchObject({ relational: true, redisProp: true, mongoProp: false });
  });

  it('versions: mongodb 5.16.0; jedis 8.1.0 / 7.5.3; lettuce 7.9.0.RELEASE / 6.9.0.RELEASE; all wired', () => {
    const get = (id: string) => catalog.options.find((o) => o.id === id)!;
    expect(get('mongodb').versions.map((v) => [v.label, v.version])).toEqual([['current', '5.16.0']]);
    expect(get('jedis').versions.map((v) => [v.label, v.version])).toEqual([['current', '8.1.0'], ['previous', '7.5.3']]);
    expect(get('lettuce').versions.map((v) => [v.label, v.version])).toEqual([['current', '7.9.0.RELEASE'], ['previous', '6.9.0.RELEASE']]);
    for (const id of ['mongodb', 'jedis', 'lettuce']) {
      expect(get(id).depth, id).toBe('wired');
      expect(get(id).module, id).toBe('db');
    }
  });

  it('jedis pins slf4j-api (it brings 1.7.36) as managedOnly', () => {
    const pom = pomXml(text(dbTree('single', ['jedis'], { logging: [] }).tree, 'pom.xml'));
    const managed = pom.dependencyManagement.dependencies.dependency as { artifactId: string; version: string }[];
    expect(managed.some((d) => d.artifactId === 'slf4j-api')).toBe(true);
    expect(pom.properties['slf4j-api.version']).toBe('2.0.20');
    expect(artifactIds(dbTree('single', ['jedis'], { logging: [] }).tree)).not.toContain('slf4j-api');
  });

  it('the README has a Database section with a usage example per client, also without a relational library', () => {
    for (const [db, needle] of [['mongodb', 'MongoClients'], ['jedis', 'RedisClient redis = RedisClients.fromConfig()'], ['lettuce', 'RedisClients']] as const) {
      const readme = text(dbTree('single', [db]).tree, 'README.md');
      expect(readme, db).toContain('## Database');
      expect(readme, db).toContain(needle);
      expect(readme, db).not.toContain('HikariCP');
    }
  });

  it('with Cucumber the README says that no DB step definitions are generated', () => {
    const { tree } = dbTree('single', ['jdbc', 'lettuce'], { approach: ['cucumber'] });
    expect(text(tree, 'README.md')).toMatch(/no step definitions for the database/i);
    expect([...tree.keys()].some((p) => /steps\/.*(Db|Redis|Mongo)/i.test(p))).toBe(false);
  });

  describe('Testcontainers with MongoDB and Redis', () => {
    const tcTest = (tree: FileTree, name: string) => text(tree, `${TEST}/tests/db/docker/${name}.java`);

    it('is enabled by mongodb, jedis or lettuce alone', () => {
      const base = defaultSelection(catalog, project);
      for (const db of ['mongodb', 'jedis', 'lettuce']) {
        const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: [db] } };
        expect(evaluate(catalog, selection)['testcontainers']?.state, db).not.toBe('disabled');
      }
    });

    it('hidden testcontainers-mongodb mirrors the variants (2.x testcontainers-mongodb, 1.x mongodb)', () => {
      const tc = catalog.options.find((o) => o.id === 'testcontainers')!;
      const o = catalog.options.find((x) => x.id === 'testcontainers-mongodb')!;
      expect(o.status).toBe('hidden');
      expect(o.versions.map((v) => [v.label, v.version])).toEqual(tc.versions.map((v) => [v.label, v.version]));
      expect(o.versions.find((v) => v.label === 'current')!.artifacts.map((a) => a.artifactId)).toEqual(['testcontainers-mongodb']);
      expect(o.versions.find((v) => v.label === 'previous')!.artifacts.map((a) => a.artifactId)).toEqual(['mongodb']);
    });

    it('MongoContainerTest inserts and reads a document (JUnit 6), guarded on Docker, tagged docker', () => {
      const { tree } = dbTree('single', ['mongodb', 'testcontainers']);
      const t = tcTest(tree, 'MongoContainerTest');
      expect(t).toContain('@Tag("docker")');
      expect(t).toContain('Assumptions.assumeTrue(');
      expect(t).toContain('mongo:8.0');
      expect(t).toContain('org.testcontainers.mongodb.MongoDBContainer');
      expect(t).toContain('MongoClients.create(');
      expect(t).toContain('insertOne');
      expect(t).toContain('assertEquals(');
      expect(tree.has('src/test/resources/db/container-schema.sql')).toBe(false);
      expect(tree.has(`${TEST}/tests/db/docker/ContainerSchema.java`)).toBe(false);
      expect(artifactIds(tree)).toEqual(expect.arrayContaining(['testcontainers', 'testcontainers-mongodb']));
    });

    it('RedisContainerTest uses GenericContainer redis:7-alpine and the selected client', () => {
      const jedisTree = dbTree('single', ['jedis', 'testcontainers']).tree;
      const jedis = tcTest(jedisTree, 'RedisContainerTest');
      expect(jedis).toContain('GenericContainer');
      expect(jedis).toContain('redis:7-alpine');
      expect(jedis).toContain('6379');
      expect(jedis).toContain('import redis.clients.jedis.RedisClient;');
      expect(jedis).not.toContain('JedisPooled');
      expect(jedis).toContain('Assumptions.assumeTrue(');
      expect(jedis).toContain('@Tag("docker")');
      const lettuce = tcTest(dbTree('single', ['lettuce', 'testcontainers']).tree, 'RedisContainerTest');
      expect(lettuce).toContain('import io.lettuce.core.RedisClient;');
      expect(lettuce).not.toContain('redis.clients');
      expect(artifactIds(jedisTree)).not.toContain('testcontainers-mongodb');
    });

    it('TestNG variants use groups and SkipException', () => {
      const { tree } = dbTree('single', ['mongodb', 'lettuce', 'testcontainers'], { runner: ['testng'] });
      for (const name of ['MongoContainerTest', 'RedisContainerTest']) {
        const t = tcTest(tree, name);
        expect(t, name).toContain('groups = "docker"');
        expect(t, name).toContain('throw new SkipException("Docker is not available")');
        expect(t, name).not.toContain('org.junit');
      }
    });

    it('the 1.x line uses the old packages', () => {
      const base = defaultSelection(catalog, project);
      const selection: Selection = { ...base, structure: 'single', choices: { ...base.choices, web: [], api: [], db: ['mongodb', 'testcontainers'] } };
      const resolved = resolve(catalog, selection, { testcontainers: 'previous', 'testcontainers-mongodb': 'previous' });
      const tree = generate(resolved, templates, META);
      expect(tcTest(tree, 'MongoContainerTest')).toContain('org.testcontainers.containers.MongoDBContainer');
    });

    it('no container tests with BDD or without examples; multi-module puts them in db-tests', () => {
      const bdd = dbTree('single', ['mongodb', 'jedis', 'testcontainers'], { approach: ['cucumber'] }).tree;
      expect([...bdd.keys()].some((p) => p.endsWith('ContainerTest.java'))).toBe(false);
      const none = dbTree('single', ['mongodb', 'jedis', 'testcontainers'], {}, { includeExamples: false }).tree;
      expect([...none.keys()].some((p) => p.endsWith('ContainerTest.java'))).toBe(false);
      const multi = dbTree('multi', ['mongodb', 'jedis', 'testcontainers']).tree;
      const names = [...multi.keys()].filter((p) => p.endsWith('ContainerTest.java'));
      expect(names.map((p) => p.split('/').pop()).sort()).toEqual(['MongoContainerTest.java', 'RedisContainerTest.java']);
      expect(names.every((p) => p.startsWith('db-tests/'))).toBe(true);
    });
  });

  it('multi-module: the factories live in framework-db and match the selected client (main templates see no here flags)', () => {
    const jedis = dbTree('multi', ['jedis', 'mongodb']).tree;
    const factory = text(jedis, `framework/framework-db/${MAIN}/db/redis/RedisClients.java`);
    expect(factory).toContain('redis.clients.jedis.RedisClient');
    expect(factory).not.toContain('io.lettuce');
    expect(jedis.has(`framework/framework-db/${MAIN}/db/mongo/MongoClients.java`)).toBe(true);
    const lettuce = text(dbTree('multi', ['lettuce']).tree, `framework/framework-db/${MAIN}/db/redis/RedisClients.java`);
    expect(lettuce).toContain('io.lettuce.core.RedisClient');
    const base = defaultSelection(catalog, project);
    const selection: Selection = { ...base, structure: 'multi', choices: { ...base.choices, web: [], api: [], db: ['jedis'] } };
    const legacy = generate(resolve(catalog, selection, { jedis: 'previous' }), templates, META);
    expect(text(legacy, `framework/framework-db/${MAIN}/db/redis/RedisClients.java`)).toContain('JedisPooled');
  });

  describe('Testcontainers placement in multi-module projects', () => {
    const deps = (tree: FileTree, path: string): string[] => {
      const d = pomXml(text(tree, path)).dependencies?.dependency as { artifactId: string }[] | undefined;
      return (d ?? []).map((x) => x.artifactId);
    };

    it('api + db + testcontainers: only db-tests has the Testcontainers artifacts', () => {
      const { tree } = dbTree('multi', ['jdbc', 'postgresql', 'mongodb', 'testcontainers'], { api: ['rest-assured', 'json-schema-validator'] });
      const poms = [...tree.keys()].filter((p) => p.endsWith('pom.xml'));
      expect(poms.some((p) => p.startsWith('tests/api-tests') || p.startsWith('api-tests'))).toBe(true);
      const holders = poms.filter((p) => deps(tree, p).some((a) => a.includes('testcontainers')));
      expect(holders.map((p) => p.split('/').slice(-2, -1)[0])).toEqual(['db-tests']);
      const api = poms.find((p) => p.endsWith('api-tests/pom.xml'))!;
      expect(deps(tree, api).filter((a) => a.includes('testcontainers'))).toEqual([]);
      const db = poms.find((p) => p.endsWith('db-tests/pom.xml'))!;
      expect(deps(tree, db)).toEqual(expect.arrayContaining(['testcontainers', 'testcontainers-postgresql', 'testcontainers-mongodb']));
    });

    it('non-database test artifacts, runner and assertions stay in every tests module', () => {
      const { tree } = dbTree('multi', ['jdbc', 'testcontainers', 'postgresql'], { api: ['rest-assured', 'json-schema-validator'] });
      const api = [...tree.keys()].find((p) => p.endsWith('api-tests/pom.xml'))!;
      expect(deps(tree, api)).toEqual(expect.arrayContaining(['json-schema-validator', 'assertj-core']));
    });

    it('api extras + Selenium (no db): e2e-tests still gets json-schema-validator, jsonunit and pact, as before Plan 3c', () => {
      const { tree } = dbTree('multi', [], {
        runner: ['junit5'],
        web: ['selenium'],
        api: ['rest-assured', 'json-schema-validator', 'jsonunit', 'pact'],
      });
      const e2e = [...tree.keys()].find((p) => p.endsWith('e2e-tests/pom.xml'))!;
      expect(e2e).toBeDefined();
      expect(deps(tree, e2e)).toEqual(expect.arrayContaining(['json-schema-validator', 'json-unit-assertj']));
      const groups = (pomXml(text(tree, e2e)).dependencies?.dependency as { groupId: string }[]).map((x) => x.groupId);
      expect(groups).toContain('au.com.dius.pact.consumer');
    });
  });
});

describe('Final review fixes (Plan 3c)', () => {
  it('M1: the README names the smoke test of every selected access library', () => {
    const names: Record<string, string> = {
      jdbc: 'JdbcUserSmokeTest',
      'spring-jdbc': 'SpringJdbcUserSmokeTest',
      jdbi: 'JdbiUserSmokeTest',
      mybatis: 'MyBatisUserSmokeTest',
      hibernate: 'HibernateUserSmokeTest',
    };
    for (const [id, name] of Object.entries(names)) {
      const readme = text(dbTree('single', [id]).tree, 'README.md');
      expect(readme, id).toContain(`\`${name}\``);
      for (const other of Object.values(names).filter((n) => n !== name)) expect(readme, `${id} vs ${other}`).not.toContain(`\`${other}\``);
    }
    const both = text(dbTree('single', ['jdbc', 'hibernate']).tree, 'README.md');
    expect(both).toContain('`JdbcUserSmokeTest`');
    expect(both).toContain('`HibernateUserSmokeTest`');
  });

  it('M3: DbConfig.toString masks credentials in the URL', () => {
    const src = text(dbTree('single', ['jdbc']).tree, `${MAIN}/db/DbConfig.java`);
    expect(src).toContain('maskUrl');
    expect(src).toContain('***');
    expect(src).toMatch(/password|pwd/i);
  });
});
