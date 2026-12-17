/**
 * What `pyproject.toml` and the rest of a generated Python project need of the resolved options (plan 9a): the Python
 * version of the `build` option (R-P3), the import package of the framework code (R-P5), the pinned PyPI packages
 * (R-P2) and the uv version (R-P4). `pyproject.toml` itself is the `core/pyproject.toml.hbs` template (R-P6).
 */
import type { ResolvedProject } from '@fb/engine';

/**
 * Python 3.14 `keyword.kwlist` + `keyword.softkwlist`: an import package with one of these names cannot be imported (or
 * reads badly), so `pythonPackageOf` adds a suffix.
 */
export const PYTHON_KEYWORDS: readonly string[] = [
  'False',
  'None',
  'True',
  'and',
  'as',
  'assert',
  'async',
  'await',
  'break',
  'class',
  'continue',
  'def',
  'del',
  'elif',
  'else',
  'except',
  'finally',
  'for',
  'from',
  'global',
  'if',
  'import',
  'in',
  'is',
  'lambda',
  'nonlocal',
  'not',
  'or',
  'pass',
  'raise',
  'return',
  'try',
  'while',
  'with',
  'yield',
  '_',
  'case',
  'match',
  'type',
];

/**
 * The top-level names of the generated project itself (`demo_sut/`, `tests/`, `src/`, `conftest.py`): a framework
 * package with one of these names is shadowed by, or shadows, the project's own folder.
 */
export const PROJECT_TOP_LEVEL_NAMES: readonly string[] = ['conftest', 'demo_sut', 'src', 'tests'];

/**
 * The union of `sys.stdlib_module_names` of Python 3.12 to 3.15 that an artifactId can spell (lowercase): with
 * `pythonpath = ["src"]` a framework package `src/logging` would shadow the standard library.
 */
export const PYTHON_STDLIB_MODULES: readonly string[] = [
  'abc',
  'aifc',
  'annotationlib',
  'antigravity',
  'argparse',
  'array',
  'ast',
  'asyncio',
  'atexit',
  'audioop',
  'base64',
  'bdb',
  'binascii',
  'bisect',
  'builtins',
  'bz2',
  'calendar',
  'cgi',
  'cgitb',
  'chunk',
  'cmath',
  'cmd',
  'code',
  'codecs',
  'codeop',
  'collections',
  'colorsys',
  'compileall',
  'compression',
  'concurrent',
  'configparser',
  'contextlib',
  'contextvars',
  'copy',
  'copyreg',
  'crypt',
  'csv',
  'ctypes',
  'curses',
  'dataclasses',
  'datetime',
  'dbm',
  'decimal',
  'difflib',
  'dis',
  'doctest',
  'email',
  'encodings',
  'ensurepip',
  'enum',
  'errno',
  'faulthandler',
  'fcntl',
  'filecmp',
  'fileinput',
  'fnmatch',
  'fractions',
  'ftplib',
  'functools',
  'gc',
  'genericpath',
  'getopt',
  'getpass',
  'gettext',
  'glob',
  'graphlib',
  'grp',
  'gzip',
  'hashlib',
  'heapq',
  'hmac',
  'html',
  'http',
  'idlelib',
  'imaplib',
  'imghdr',
  'importlib',
  'inspect',
  'io',
  'ipaddress',
  'itertools',
  'json',
  'keyword',
  'lib2to3',
  'linecache',
  'locale',
  'logging',
  'lzma',
  'mailbox',
  'mailcap',
  'marshal',
  'math',
  'mimetypes',
  'mmap',
  'modulefinder',
  'msilib',
  'msvcrt',
  'multiprocessing',
  'netrc',
  'nis',
  'nntplib',
  'nt',
  'ntpath',
  'nturl2path',
  'numbers',
  'opcode',
  'operator',
  'optparse',
  'os',
  'ossaudiodev',
  'pathlib',
  'pdb',
  'pickle',
  'pickletools',
  'pipes',
  'pkgutil',
  'platform',
  'plistlib',
  'poplib',
  'posix',
  'posixpath',
  'pprint',
  'profile',
  'profiling',
  'pstats',
  'pty',
  'pwd',
  'py_compile',
  'pyclbr',
  'pydoc',
  'pydoc_data',
  'pyexpat',
  'queue',
  'quopri',
  'random',
  're',
  'readline',
  'reprlib',
  'resource',
  'rlcompleter',
  'runpy',
  'sched',
  'secrets',
  'select',
  'selectors',
  'shelve',
  'shlex',
  'shutil',
  'signal',
  'site',
  'smtplib',
  'sndhdr',
  'socket',
  'socketserver',
  'spwd',
  'sqlite3',
  'sre_compile',
  'sre_constants',
  'sre_parse',
  'ssl',
  'stat',
  'statistics',
  'string',
  'stringprep',
  'struct',
  'subprocess',
  'sunau',
  'symtable',
  'sys',
  'sysconfig',
  'syslog',
  'tabnanny',
  'tarfile',
  'telnetlib',
  'tempfile',
  'termios',
  'textwrap',
  'this',
  'threading',
  'time',
  'timeit',
  'tkinter',
  'token',
  'tokenize',
  'tomllib',
  'trace',
  'traceback',
  'tracemalloc',
  'tty',
  'turtle',
  'turtledemo',
  'types',
  'typing',
  'unicodedata',
  'unittest',
  'urllib',
  'uu',
  'uuid',
  'venv',
  'warnings',
  'wave',
  'weakref',
  'webbrowser',
  'winreg',
  'winsound',
  'wsgiref',
  'xdrlib',
  'xml',
  'xmlrpc',
  'zipapp',
  'zipfile',
  'zipimport',
  'zlib',
  'zoneinfo',
];

/**
 * The import names and requirements of the PyPI distributions the Python catalog pins, by normalized name (PEP 503),
 * read from the `RECORD` files and `uv tree` of a project with every option. A distribution not listed here imports
 * as its normalized name with `-` → `_` and requires nothing known.
 */
const DISTRIBUTIONS: Readonly<Record<string, { imports?: readonly string[]; requires?: readonly string[] }>> = {
  'allure-pytest': { requires: ['allure-python-commons', 'pytest'] },
  'allure-python-commons': { imports: ['allure', 'allure_commons'], requires: ['attrs', 'pluggy'] },
  anyio: { requires: ['idna', 'typing-extensions'] },
  'argon2-cffi': { imports: ['argon2'], requires: ['argon2-cffi-bindings'] },
  'argon2-cffi-bindings': { imports: ['_argon2_cffi_bindings'], requires: ['cffi'] },
  asyncua: { requires: ['aiosqlite', 'anyio', 'cryptography', 'python-dateutil', 'pytz', 'sortedcontainers'] },
  attrs: { imports: ['attr', 'attrs'] },
  'axe-playwright-python': { requires: ['playwright'] },
  'azure-core': { imports: ['azure'], requires: ['requests', 'typing-extensions'] },
  'azure-storage-blob': {
    imports: ['azure'],
    requires: ['azure-core', 'cryptography', 'isodate', 'typing-extensions'],
  },
  bandit: { requires: ['colorama', 'pyyaml', 'rich', 'stevedore'] },
  beautifulsoup4: { imports: ['bs4'], requires: ['soupsieve', 'typing-extensions'] },
  bidict: { requires: ['typing-extensions'] },
  'boolean-py': { imports: ['boolean'] },
  boto3: { requires: ['botocore', 'jmespath', 's3transfer'] },
  'boto3-stubs': { imports: [], requires: ['botocore-stubs', 'types-s3transfer'] },
  botocore: { requires: ['jmespath', 'python-dateutil', 'urllib3'] },
  'botocore-stubs': { imports: [] },
  brotli: { imports: ['_brotli', 'brotli'] },
  cachecontrol: { requires: ['msgpack', 'requests'] },
  cffi: { imports: ['_cffi_backend', 'cffi'], requires: ['pycparser'] },
  cryptography: { requires: ['cffi'] },
  'cyclonedx-python-lib': {
    imports: ['cyclonedx'],
    requires: ['license-expression', 'packageurl-python', 'py-serializable', 'sortedcontainers', 'typing-extensions'],
  },
  deptry: { requires: ['click', 'colorama', 'packaging', 'requirements-parser'] },
  docker: { requires: ['pywin32', 'requests', 'urllib3'] },
  faker: { requires: ['tzdata'] },
  flask: { requires: ['blinker', 'click', 'itsdangerous', 'jinja2', 'markupsafe', 'werkzeug'] },
  'flask-cors': { requires: ['flask', 'typing-extensions', 'werkzeug'] },
  'flask-login': { requires: ['flask', 'werkzeug'] },
  freezegun: { requires: ['python-dateutil'] },
  gevent: { requires: ['cffi', 'greenlet', 'zope-event', 'zope-interface'] },
  geventhttpclient: { requires: ['brotli', 'certifi', 'gevent'] },
  'google-api-core': {
    imports: ['google'],
    requires: ['google-auth', 'googleapis-common-protos', 'opentelemetry-api', 'proto-plus', 'protobuf', 'requests'],
  },
  'google-auth': { imports: ['google'], requires: ['cryptography', 'pyasn1-modules'] },
  'google-cloud-core': { imports: ['google'], requires: ['google-api-core', 'google-auth'] },
  'google-cloud-storage': {
    imports: ['google'],
    requires: ['google-api-core', 'google-auth', 'google-cloud-core', 'google-crc32c', 'google-resumable-media', 'requests'],
  },
  'google-resumable-media': { imports: ['google'], requires: ['google-crc32c'] },
  'googleapis-common-protos': { imports: ['google'], requires: ['protobuf'] },
  httpcore: { requires: ['certifi', 'h11'] },
  httpx: { requires: ['anyio', 'certifi', 'httpcore', 'idna'] },
  jinja2: { requires: ['markupsafe'] },
  joserfc: { requires: ['cryptography'] },
  jproperties: { requires: ['six'] },
  jsonschema: { requires: ['attrs', 'jsonschema-specifications', 'referencing', 'rpds-py'] },
  'jsonschema-specifications': { requires: ['referencing'] },
  librt: { requires: ['mypy-extensions'] },
  'license-expression': { requires: ['boolean-py'] },
  locust: {
    imports: ['locust', 'pytest_locust'],
    requires: [
      'certifi', 'configargparse', 'flask', 'flask-cors', 'flask-login', 'gevent', 'geventhttpclient', 'msgpack', 'psutil',
      'pytest', 'python-engineio', 'python-socketio', 'pywin32', 'pyzmq', 'requests', 'typing-extensions', 'urllib3',
      'werkzeug',
    ],
  },
  loguru: { requires: ['colorama', 'win32-setctime'] },
  'markdown-it-py': { imports: ['markdown_it'], requires: ['mdurl'] },
  minio: { requires: ['argon2-cffi', 'certifi', 'pycryptodome', 'typing-extensions', 'urllib3'] },
  mypy: {
    imports: ['mypy', 'mypyc'],
    requires: ['ast-serialize', 'librt', 'mypy-extensions', 'pathspec', 'typing-extensions'],
  },
  'opentelemetry-api': { imports: ['opentelemetry'], requires: ['typing-extensions'] },
  'packageurl-python': { imports: ['packageurl'] },
  'paho-mqtt': { imports: ['paho'] },
  paramiko: { requires: ['bcrypt', 'cryptography', 'invoke', 'pynacl'] },
  pillow: { imports: ['PIL'] },
  'pip-api': { requires: ['pip'] },
  'pip-audit': {
    requires: [
      'cachecontrol', 'cyclonedx-python-lib', 'packaging', 'pip-api', 'pip-requirements-parser', 'platformdirs', 'requests',
      'rich', 'tomli-w',
    ],
  },
  'pip-requirements-parser': {
    imports: ['packaging_legacy_version', 'pip_requirements_parser'],
    requires: ['packaging', 'pyparsing'],
  },
  playwright: { requires: ['greenlet'] },
  'pre-commit': { requires: ['cfgv', 'identify', 'nodeenv', 'pyyaml', 'virtualenv'] },
  'proto-plus': { imports: ['proto'], requires: ['protobuf'] },
  protobuf: { imports: ['google'] },
  'py-serializable': { requires: ['defusedxml'] },
  'pyasn1-modules': { requires: ['pyasn1'] },
  pycryptodome: { imports: ['Crypto'] },
  pydantic: { requires: ['annotated-types', 'pydantic-core', 'typing-extensions', 'typing-inspection'] },
  'pydantic-core': { requires: ['typing-extensions'] },
  pyjwt: { imports: ['jwt'] },
  pynacl: { imports: ['nacl'], requires: ['cffi'] },
  pyright: { requires: ['nodeenv', 'typing-extensions'] },
  pyserial: { imports: ['serial'] },
  pysnmp: { requires: ['pyasn1'] },
  pysonar: { imports: ['pysonar_scanner'], requires: ['certifi', 'jproperties', 'requests', 'tomli', 'urllib3'] },
  pytest: { imports: ['_pytest', 'py', 'pytest'], requires: ['colorama', 'iniconfig', 'packaging', 'pluggy', 'pygments'] },
  'pytest-html': { requires: ['jinja2', 'pytest', 'pytest-metadata'] },
  'pytest-metadata': { requires: ['pytest'] },
  'pytest-mock': { requires: ['pytest'] },
  'pytest-playwright': { requires: ['playwright', 'pytest', 'python-slugify'] },
  'pytest-rerunfailures': { requires: ['packaging', 'pytest'] },
  'pytest-timeout': { requires: ['pytest'] },
  'pytest-xdist': { imports: ['xdist'], requires: ['execnet', 'pluggy', 'pytest'] },
  'python-dateutil': { imports: ['dateutil'], requires: ['tzdata'] },
  'python-discovery': { requires: ['filelock'] },
  'python-dotenv': { imports: ['dotenv'] },
  'python-engineio': { imports: ['engineio'], requires: ['simple-websocket'] },
  'python-slugify': { imports: ['slugify'], requires: ['text-unidecode'] },
  'python-socketio': { imports: ['socketio'], requires: ['bidict', 'python-engineio'] },
  pywin32: {
    imports: ['adodbapi', 'isapi', 'pythoncom', 'pythonwin', 'pywin32_system32', 'win32', 'win32com', 'win32comext'],
  },
  pyyaml: { imports: ['_yaml', 'yaml'] },
  pyzmq: { imports: ['zmq'], requires: ['cffi'] },
  referencing: { requires: ['attrs', 'rpds-py', 'typing-extensions'] },
  requests: { requires: ['certifi', 'charset-normalizer', 'idna', 'urllib3'] },
  'requirements-parser': { imports: ['requirements'], requires: ['packaging'] },
  responses: { requires: ['pyyaml', 'requests', 'urllib3'] },
  respx: { requires: ['httpx'] },
  rich: { requires: ['markdown-it-py', 'pygments'] },
  'rpds-py': { imports: ['rpds'] },
  s3transfer: { requires: ['botocore'] },
  'simple-websocket': { requires: ['wsproto'] },
  testcontainers: { requires: ['docker', 'python-dotenv', 'typing-extensions', 'urllib3', 'wrapt'] },
  'time-machine': { imports: ['_time_machine', 'time_machine'] },
  'types-jsonschema': { imports: [], requires: ['referencing'] },
  'types-paramiko': { imports: [], requires: ['cryptography'] },
  'types-pyserial': { imports: [] },
  'types-s3transfer': { imports: [] },
  'typing-inspection': { requires: ['typing-extensions'] },
  virtualenv: {
    requires: ['distlib', 'filelock', 'packaging', 'platformdirs', 'python-discovery', 'typing-extensions'],
  },
  vulture: { imports: ['dev', 'vulture'] },
  werkzeug: { requires: ['markupsafe'] },
  wsproto: { requires: ['h11'] },
  'zope-event': { imports: ['zope'] },
  'zope-interface': { imports: ['zope'] },
};

const RESERVED = new Set([...PYTHON_KEYWORDS, ...PROJECT_TOP_LEVEL_NAMES, ...PYTHON_STDLIB_MODULES]);
const PYTHON_VERSION = /^3\.([0-9]+)$/;
const UV_SPEC = /^uv@([0-9]+\.[0-9]+\.[0-9]+)$/;

/** The Python version of the resolved `build` option (`"3.14"`), never `runtimeVersion` (R-P3). */
export function pythonVersionOf(resolved: ResolvedProject): string {
  const build = resolved.options.find(({ option }) => option.step === 'build');
  if (build === undefined) throw new Error('The Python project has no build option.');
  const { version } = build.variant;
  if (!PYTHON_VERSION.test(version)) {
    throw new Error(`Build option "${build.option.id}" has version "${version}", not a Python version such as 3.14.`);
  }
  return version;
}

/** Ruff's `target-version` of a Python version: `3.14` → `py314`. */
export function pythonTarget(version: string): string {
  return `py${version.replace('.', '')}`;
}

/** The normalized name of a PyPI distribution (PEP 503): `Python_Dotenv` → `python-dotenv`. */
export function normalizeDistribution(name: string): string {
  return name.toLowerCase().replace(/[-_.]+/g, '-');
}

/** The normalized names of the PyPI distributions of the resolved options and of what they are known to require. */
export function pythonDistributionsOf(resolved: ResolvedProject): string[] {
  const found = new Set<string>();
  const visit = (name: string): void => {
    if (found.has(name)) return;
    found.add(name);
    for (const required of DISTRIBUTIONS[name]?.requires ?? []) visit(required);
  };
  for (const { variant } of resolved.options) {
    for (const pkg of variant.packages ?? []) visit(normalizeDistribution(pkg.name));
  }
  return [...found].sort();
}

/** The top-level import names of a PyPI distribution (normalized name). */
export function importNamesOf(distribution: string): readonly string[] {
  return DISTRIBUTIONS[distribution]?.imports ?? [distribution.replace(/-/g, '_')];
}

/**
 * The import package of the framework code (R-P5, R-P21): the artifactId with `-` → `_`, and `_pkg` after a name that
 * cannot work as a top-level package: a Python keyword, a top-level name of the project, a standard library module or
 * an import name of one of `distributions` (normalized names, see `pythonDistributionsOf`).
 */
export function pythonPackageOf(artifactId: string, distributions: Iterable<string> = []): string {
  const name = artifactId.replace(/-/g, '_');
  const reserved = new Set(RESERVED);
  for (const distribution of distributions) for (const imported of importNamesOf(distribution)) reserved.add(imported);
  return reserved.has(name) ? `${name}_pkg` : name;
}

/**
 * The `[project] name` (R-P21): the artifactId without trailing hyphens (a PEP 508 name ends with a letter or digit), or
 * `<name>-tests` when it is (PEP 503) the name of one of `distributions` — a project cannot depend on a distribution of
 * its own name.
 */
export function pythonProjectNameOf(artifactId: string, distributions: Iterable<string> = []): string {
  const name = artifactId.replace(/-+$/, '');
  return new Set(distributions).has(normalizeDistribution(name)) ? `${name}-tests` : name;
}

/** The pinned PyPI packages of the resolved options, `name==version`, sorted and deduplicated (R-P2). */
export function pythonDependencies(resolved: ResolvedProject): { main: string[]; dev: string[] } {
  // Keyed by the normalized name (PEP 503): `Faker` and `faker` are one package.
  const found = new Map<string, { name: string; version: string; dev: boolean; option: string }>();
  for (const { option, variant } of resolved.options) {
    for (const pkg of variant.packages ?? []) {
      const key = normalizeDistribution(pkg.name);
      const dev = pkg.dev === true;
      const known = found.get(key);
      if (known === undefined) {
        found.set(key, { name: pkg.name, version: pkg.version, dev, option: option.id });
      } else if (known.version !== pkg.version) {
        throw new Error(
          `PyPI package "${pkg.name}" has two versions: ${known.version} (option "${known.option}") and ${pkg.version} (option "${option.id}").`,
        );
      } else if (!dev) {
        known.dev = false;
      }
    }
  }
  const main: string[] = [];
  const dev: string[] = [];
  for (const name of [...found.keys()].sort()) {
    const pkg = found.get(name)!;
    (pkg.dev ? dev : main).push(`${pkg.name}==${pkg.version}`);
  }
  return { main, dev };
}

/** The uv version of the resolved options (`uv@0.13.15` on the `build` variants, R-P4); throws unless exactly one. */
export function uvVersionOf(resolved: ResolvedProject): string {
  let found: { spec: string; option: string } | undefined;
  for (const { option, variant } of resolved.options) {
    // The package manager step names Poetry or pip instead (plan 9b, package-manager.ts); uv stays the build's.
    if (variant.packageManager === undefined || option.step === 'buildtool') continue;
    if (found !== undefined) {
      throw new Error(
        `Two package managers are selected: ${found.spec} (option "${found.option}") and ${variant.packageManager} (option "${option.id}").`,
      );
    }
    found = { spec: variant.packageManager, option: option.id };
  }
  if (found === undefined) throw new Error('No option of the Python project names the uv version (packageManager "uv@x.y.z").');
  const match = UV_SPEC.exec(found.spec);
  if (match === null) throw new Error(`Option "${found.option}" names "${found.spec}", not uv (uv@x.y.z).`);
  return match[1]!;
}

/** A number of digits as PEP 440 writes it: without leading zeros, digit by digit (no `1e+21` of large numbers). */
const decimal = (digits: string): string => digits.replace(/^0+(?=[0-9])/, '');

/**
 * The project version as PEP 440 (uv rejects a SemVer pre-release such as `0.1.0-SNAPSHOT`): `-alpha.1`/`-a1` → `a1`,
 * `-beta.2` → `b2`, `-rc.1` → `rc1`, `-dev.3` → `.dev3`, any other pre-release (`SNAPSHOT`) → `.dev0`; build metadata
 * becomes a local version (`+build.5`; runs of `-`, `_`, `.` are one `.`, none at either end, `+-` is dropped).
 */
export function pep440VersionOf(version: string): string {
  const match = /^([0-9]+\.[0-9]+\.[0-9]+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$/.exec(version);
  if (match === null) throw new Error(`Project version "${version}" is not a semantic version.`);
  const [, core, pre, build] = match;
  let result = core!.split('.').map(decimal).join('.');
  if (pre !== undefined) {
    const known = /^(alpha|a|beta|b|rc|c|dev)[.-]?([0-9]*)$/i.exec(pre);
    if (known === null) {
      result += '.dev0';
    } else {
      const kind = known[1]!.toLowerCase();
      const n = known[2] === '' ? '0' : decimal(known[2]!);
      const tag = { alpha: 'a', a: 'a', beta: 'b', b: 'b', rc: 'rc', c: 'rc', dev: '.dev' }[kind]!;
      result += `${tag}${n}`;
    }
  }
  if (build !== undefined) {
    const local = build
      .toLowerCase()
      .split(/[-_.]+/)
      .filter((part) => part !== '')
      .map((part) => (/^[0-9]+$/.test(part) ? decimal(part) : part))
      .join('.');
    if (local !== '') result += `+${local}`;
  }
  return result;
}

/**
 * A TOML basic string of `value` (JSON's escapes are TOML's; DEL must be escaped in TOML). A lone surrogate, which no
 * TOML string can hold, becomes U+FFFD first.
 */
export function tomlString(value: string): string {
  // String.prototype.toWellFormed is ES2024 (Node 20+); the repository's TypeScript lib is ES2023.
  const wellFormed = (value as string & { toWellFormed(): string }).toWellFormed();
  return JSON.stringify(wellFormed).replace(/\x7f/g, '\\u007F');
}
