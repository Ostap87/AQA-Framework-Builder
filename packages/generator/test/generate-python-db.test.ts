import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { resolve } from '@fb/engine';
import type { Catalog, Selection } from '@fb/engine';
import { loadCatalogFromDir } from '../../cli/src/fs-catalog.ts';
import { fsTemplateSource } from '../../cli/src/fs-templates.ts';
import { coreSelection, readCombo } from '../../../harness/combo.mjs';
import type { FileTree } from '../src/generate.ts';
import { generatePython } from '../src/python/generate-py.ts';

// Plan 9d, stream I: the db step of Python projects (drivers, SQLAlchemy / SQLModel / peewee, Alembic, Testcontainers).

const ROOT = join(import.meta.dirname, '..', '..', '..');
const TEMPLATES = fsTemplateSource(join(ROOT, 'templates', 'python'));

let catalog: Catalog;
let defaults: Selection;
beforeAll(async () => {
  const loaded = await loadCatalogFromDir(join(ROOT, 'catalog', 'python'));
  // catalog/python offers only `single` until the coordinator enables `multi` (plan 9b, stream G).
  catalog = { ...loaded, structures: ['single', 'multi'] };
  defaults = coreSelection(readCombo(join(ROOT, 'harness', 'combos', 'py-defaults-single.json')).selection as Selection);
});

const selection = (
  choices: Record<string, string[]>,
  { structure = 'single', includeExamples = true }: { structure?: 'single' | 'multi'; includeExamples?: boolean } = {},
): Selection => ({
  ...defaults,
  structure,
  project: { ...defaults.project, includeExamples },
  choices: { ...defaults.choices, ...choices },
});
const gen = (...args: Parameters<typeof selection>): FileTree =>
  generatePython(resolve(catalog, selection(...args)), TEMPLATES, { generatorVersion: '0.1.0' });
const text = (tree: FileTree, path: string): string => {
  const file = tree.get(path);
  if (file === undefined) throw new Error(`missing ${path}`);
  return typeof file.content === 'string' ? file.content : new TextDecoder().decode(file.content);
};
const PKG = 'py_defaults_single';
const SRC = `src/${PKG}/db`;
const dbPaths = (tree: FileTree): string[] => [...tree.keys()].filter((p) => p.includes('/db/') || p.includes('db-tests/')).sort();

describe('Python db step (plan 9d)', () => {
  it('without a database: no db files, no settings, no docker marker', () => {
    const tree = gen({});
    expect(dbPaths(tree)).toEqual([]);
    expect(text(tree, `src/${PKG}/config/env.py`)).not.toMatch(/db_url|mongodb_uri|redis_url/);
    expect(text(tree, 'pyproject.toml')).not.toContain('docker');
    expect(text(tree, '.env.example')).not.toContain('DB_URL');
    expect(text(tree, 'README.md')).not.toContain('## Database');
  });

  it('PostgreSQL, SQLAlchemy, Alembic and Testcontainers: every file of the users example', () => {
    const tree = gen({ db: ['postgresql', 'sqlalchemy', 'alembic', 'testcontainers'] });
    expect(dbPaths(tree)).toEqual(
      [
        `${SRC}/__init__.py`,
        `${SRC}/containers.py`,
        `${SRC}/database.py`,
        `${SRC}/engine.py`,
        `${SRC}/migrate.py`,
        `${SRC}/migrations/__init__.py`,
        `${SRC}/migrations/env.py`,
        `${SRC}/migrations/script.py.mako`,
        `${SRC}/migrations/versions/__init__.py`,
        `${SRC}/migrations/versions/v0001_create_users.py`,
        `${SRC}/postgresql.py`,
        `${SRC}/sql.py`,
        `${SRC}/sqlalchemy_users.py`,
        `${SRC}/users.py`,
        `${SRC}/url.py`,
        'tests/db/__init__.py',
        'tests/db/conftest.py',
        'tests/db/test_engine.py',
        'tests/db/test_migrations.py',
        'tests/db/test_postgresql.py',
        'tests/db/test_sql.py',
        'tests/db/test_users.py',
        'tests/db/test_users_sqlalchemy.py',
        'tests/db/users_contract.py',
      ].sort(),
    );
    // The migrations make the table: the plain SQL repository has no CREATE TABLE of its own.
    expect(text(tree, `${SRC}/users.py`)).not.toContain('CREATE TABLE');
    expect(text(tree, 'tests/db/test_users.py')).toContain('migrate(');
    expect(text(tree, `${SRC}/database.py`)).toContain('"postgresql": open_postgresql,');
    const conftest = text(tree, 'tests/db/conftest.py');
    expect(conftest).toContain('pytest.param("postgresql", marks=pytest.mark.docker)');
    expect(conftest).not.toContain('"sqlite"');
    expect(conftest).toContain(`from ${PKG}.db.containers import SQL_CONTAINERS\nfrom ${PKG}.docker.docker_runtime import require_docker\n`);
    expect(conftest).toContain('    require_docker()\n    with SQL_CONTAINERS[name]() as url:');
    // The shared docker tagged run (R-P119): the testcontainers variant declares `taggedRuns: [docker]`.
    expect(tree.has(`src/${PKG}/docker/docker_runtime.py`)).toBe(true);
    expect(text(tree, `${SRC}/containers.py`)).not.toMatch(/docker_available|DockerClient/);
    const pyproject = text(tree, 'pyproject.toml');
    expect(pyproject).toContain('    "docker: left out of the default run (uv run pytest -m docker)",\n');
    expect(pyproject).toContain('    "-m",\n    "not docker",\n');
    expect(pyproject).toContain('"sqlalchemy==2.1.10"');
    expect(pyproject).toContain('"testcontainers[postgres]==4.15.0"');
    const env = text(tree, `src/${PKG}/config/env.py`);
    expect(env).toContain('    db_url: str\n');
    expect(env).toContain('        db_url=_read("DB_URL"),\n');
    expect(env).not.toMatch(/mongodb_uri|redis_url/);
    expect(text(tree, '.env.example')).toContain('#   postgresql://user:password@host:5432/database\nDB_URL=\n');
    const readme = text(tree, 'README.md');
    expect(readme).toContain('## Database');
    expect(readme).toContain('| `uv run pytest -m docker` |');
  });

  it('SQLite alone: the users example on a file in pytest\'s temporary folder, no Docker', () => {
    const tree = gen({ db: ['sqlite'] });
    expect(dbPaths(tree)).toEqual(
      [
        `${SRC}/__init__.py`,
        `${SRC}/database.py`,
        `${SRC}/sql.py`,
        `${SRC}/sqlite.py`,
        `${SRC}/users.py`,
        `${SRC}/url.py`,
        'tests/db/__init__.py',
        'tests/db/conftest.py',
        'tests/db/test_sql.py',
        'tests/db/test_sqlite.py',
        'tests/db/test_users.py',
        'tests/db/users_contract.py',
      ].sort(),
    );
    expect(text(tree, `${SRC}/users.py`)).toContain('CREATE TABLE users');
    expect(text(tree, 'tests/db/conftest.py')).toContain('"sqlite"');
    expect(text(tree, 'tests/db/conftest.py')).not.toContain('docker');
    expect(text(tree, 'pyproject.toml')).not.toContain('docker');
    expect(text(tree, `src/${PKG}/config/env.py`)).toContain('        db_url=_read("DB_URL", "sqlite::memory:"),\n');
  });

  it('a server database without Testcontainers or SQLite: the statement test only, no users tests', () => {
    const tree = gen({ db: ['mssql', 'sqlmodel'] });
    const paths = dbPaths(tree);
    expect(paths).toContain('tests/db/test_mssql.py');
    expect(paths).toContain('tests/db/test_engine.py');
    expect(paths).toContain(`${SRC}/sqlmodel_users.py`);
    expect(paths.filter((p) => /users_contract|test_users|conftest/.test(p))).toEqual([]);
  });

  it('every SQL database with peewee and SQLModel: one target each, peewee skips SQL Server and Oracle', () => {
    const tree = gen({ db: ['postgresql', 'mysql', 'mariadb', 'mssql', 'oracle', 'sqlite', 'peewee', 'sqlmodel', 'testcontainers'] });
    const conftest = text(tree, 'tests/db/conftest.py');
    for (const name of ['postgresql', 'mysql', 'mariadb', 'mssql', 'oracle']) {
      expect(conftest).toContain(`pytest.param("${name}", marks=pytest.mark.docker)`);
    }
    expect(conftest).toContain('    "sqlite",\n');
    expect(text(tree, `${SRC}/database.py`)).toContain('"mariadb": open_mysql,');
    expect(text(tree, 'tests/db/test_users_peewee.py')).toContain('("mssql", "oracle")');
    expect(dbPaths(tree)).toEqual(expect.arrayContaining([`${SRC}/peewee_database.py`, `${SRC}/peewee_users.py`, `${SRC}/sqlmodel_users.py`]));
    expect(text(tree, 'pyproject.toml')).toContain('"testcontainers[mssql,mysql,oracle,postgres]==4.15.0"');
  });

  it('MongoDB and Redis: their settings, modules and container tests', () => {
    const tree = gen({ db: ['mongodb', 'redis', 'testcontainers'] });
    expect(dbPaths(tree)).toEqual(
      [
        `${SRC}/__init__.py`,
        `${SRC}/containers.py`,
        `${SRC}/key_value_store.py`,
        `${SRC}/mongodb.py`,
        'tests/db/__init__.py',
        'tests/db/test_key_value_store.py',
        'tests/db/test_mongodb.py',
      ].sort(),
    );
    const env = text(tree, `src/${PKG}/config/env.py`);
    expect(env).toContain('        mongodb_uri=_read("MONGODB_URI", "mongodb://localhost:27017/tests"),\n');
    expect(env).toContain('        redis_url=_read("REDIS_URL", "redis://localhost:6379"),\n');
    expect(env).not.toContain('db_url');
    expect(text(tree, '.env.example')).toMatch(/MONGODB_URI=\n[\s\S]*REDIS_URL=\n/);
    expect(text(tree, 'tests/db/test_mongodb.py')).toContain('@pytest.mark.docker');
  });

  it('without examples: the framework code only, no tests and no users example', () => {
    const tree = gen({ db: ['postgresql', 'sqlalchemy', 'alembic', 'mongodb', 'redis', 'testcontainers'] }, { includeExamples: false });
    const paths = dbPaths(tree);
    expect(paths.filter((p) => p.startsWith('tests/'))).toEqual([]);
    expect(paths.filter((p) => /users|v0001/.test(p))).toEqual([]);
    expect(paths).toEqual(expect.arrayContaining([`${SRC}/migrate.py`, `${SRC}/migrations/versions/__init__.py`, `${SRC}/containers.py`]));
    // The marker stays registered: your own docker tests need it.
    expect(text(tree, 'pyproject.toml')).toContain('"not docker",');
  });

  it('multi: the code in framework-db, the tests in db-tests, imports of the module packages', () => {
    const tree = gen({ db: ['postgresql', 'sqlalchemy', 'mongodb', 'redis', 'testcontainers'] }, { structure: 'multi' });
    const db = `framework/framework-db/src/${PKG}_db/db`;
    const tests = `tests/db-tests/${PKG}_db_tests`;
    expect(tree.has(`${db}/sql.py`)).toBe(true);
    expect(tree.has(`${db}/containers.py`)).toBe(true);
    expect(tree.has(`${tests}/conftest.py`)).toBe(true);
    expect(text(tree, `${tests}/test_mongodb.py`)).toContain(`from ${PKG}_db.db.mongodb import`);
    // isort: <package>_core (the docker helper) sorts before <package>_db.
    expect(text(tree, `${tests}/test_mongodb.py`)).toContain(
      `from ${PKG}_core.docker.docker_runtime import require_docker\nfrom ${PKG}_db.db.containers import mongodb_container\n`,
    );
    expect(text(tree, `${tests}/conftest.py`)).toContain(
      `from ${PKG}_core.docker.docker_runtime import require_docker\nfrom ${PKG}_db.db.containers import SQL_CONTAINERS\n`,
    );
    expect(text(tree, `${tests}/test_users.py`)).toContain('from .users_contract import SqlTarget, UsersContract');
    expect(dbPaths(tree).filter((p) => p.startsWith('src/') || p.startsWith('tests/db/'))).toEqual([]);
  });

  // QI-9d-1: `ruff format` turns a docstring whose text is one line into `"""text"""`, so a rendered `"""text` with the
  // closing quotes alone on the next line fails `ruff format --check`.
  it.each(['postgresql', 'mysql', 'mariadb', 'mssql', 'oracle', 'sqlite', 'mongodb', 'redis'].flatMap((db) =>
    db === 'sqlite' ? [[db, false]] : [[db, false], [db, true]],
  ))('%s, Testcontainers %s: no one-line docstring with its closing quotes on a line of their own', (db, testcontainers) => {
    const orm = ['mongodb', 'redis'].includes(db) ? [] : db === 'mssql' || db === 'oracle' ? ['sqlalchemy'] : ['sqlalchemy', 'peewee'];
    const tree = gen({ db: [db, ...orm, ...(testcontainers === true ? ['testcontainers'] : [])] });
    const python = [...tree.keys()].filter((p) => p.endsWith('.py'));
    expect(python.length).toBeGreaterThan(0);
    for (const path of python) {
      expect(text(tree, path), path).not.toMatch(/^[ \t]*"""[^"\n]*\S[^"\n]*\n[ \t]*"""[ \t]*$/m);
      expect(text(tree, path), path).not.toMatch(/[ \t]+$/m);
    }
  });

  // RI-9d-4: the `-n 0` of the README is a convention; the root conftest makes a docker run in more workers stop.
  it('pytest-xdist with Testcontainers: the conftest stops docker tests given to more than one worker', () => {
    const guard = '@pytest.hookimpl(trylast=True)\ndef pytest_collection_finish(session: pytest.Session) -> None:';
    const tree = gen({ runner: ['pytest', 'pytest-xdist'], db: ['mysql', 'testcontainers'] });
    const conftest = text(tree, 'tests/conftest.py');
    expect(conftest).toContain(guard);
    expect(conftest).toContain('if workerinput is None or workerinput["workercount"] < 2:');
    expect(conftest).toContain('item.get_closest_marker("docker")');
    expect(conftest).toContain('"run them with `uv run pytest -m docker -n 0`"');
    expect(text(tree, 'README.md')).toContain('stops with a usage error before a container starts (`tests/conftest.py`)');
    expect(text(tree, 'README.md')).toContain('| `uv run pytest -m docker -n 0` |');
    const multi = gen({ runner: ['pytest', 'pytest-xdist'], db: ['mysql', 'testcontainers'] }, { structure: 'multi' });
    expect(text(multi, 'conftest.py')).toContain(guard);
    const others: Record<string, string[]>[] = [{ db: ['mysql', 'testcontainers'] }, { runner: ['pytest', 'pytest-xdist'], db: ['mysql'] }];
    for (const choices of others) {
      const other = gen(choices);
      expect(text(other, 'tests/conftest.py')).not.toContain('pytest_collection_finish');
      expect(text(other, 'README.md')).not.toContain('usage error');
    }
  });

  it('peewee on a server database: its connect options are tested without a server; SQLite alone has no such test', () => {
    const tree = gen({ db: ['postgresql', 'mariadb', 'peewee'] });
    const test = text(tree, 'tests/db/test_peewee_database.py');
    expect(test).toContain('open_peewee("mariadb://app:123456@db:3306/2024?connect_timeout=5&program_name=007")');
    expect(test).toContain('def test_the_url_gives_the_connect_options_of_psycopg()');
    expect(test).toContain('open_peewee("postgresql://app:secret@db/tests?" + query)');
    expect(text(tree, `${SRC}/peewee_database.py`)).toContain(`from ${PKG}.db.mysql import MYSQL_OPTION_TYPES\n`);
    const sqlite = gen({ db: ['sqlite', 'peewee'] });
    expect(sqlite.has('tests/db/test_peewee_database.py')).toBe(false);
    expect(text(sqlite, `${SRC}/peewee_database.py`)).not.toContain('MYSQL_OPTION_TYPES');
  });

  it('README: the ?? rule, the typed query options, Oracle 23ai, and the pip constraints file', () => {
    const readme = text(gen({ buildtool: ['pip'], db: ['postgresql', 'oracle', 'testcontainers'] }), 'README.md');
    expect(readme).toContain('Write every `?` the SQL\n  needs as text as `??`: in string literals and in comments, and in the PostgreSQL jsonb operators');
    expect(readme).toContain('`*_OPTION_TYPES` become numbers or booleans, every other value stays text');
    expect(readme).toContain('which Oracle has since 23ai (the `gvenzl/oracle-free` image\n  of the containers is 23ai)');
    expect(readme).toContain('`pip freeze --exclude-editable > constraints.txt` once (pip takes no editable install as a constraint)');
    expect(readme).toContain('with `pip install --group dev -c constraints.txt`.');
    const uv = text(gen({ db: ['sqlite'] }), 'README.md');
    expect(uv).not.toMatch(/constraints\.txt|23ai|_OPTION_TYPES|jsonb/);
    expect(uv).toContain('needs as text as `??`: in string literals and in comments.');
  });

  it('Poetry and pip: the docker marker names their run command', () => {
    for (const [buildtool, run] of [
      ['poetry', 'poetry run '],
      ['pip', ''],
    ] as const) {
      const pyproject = text(gen({ buildtool: [buildtool], db: ['redis', 'testcontainers'] }), 'pyproject.toml');
      expect(pyproject).toContain(`"docker: left out of the default run (${run}pytest -m docker)",`);
    }
  });
});
