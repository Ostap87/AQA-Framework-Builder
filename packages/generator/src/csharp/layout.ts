/**
 * Where the files of a C# project go (plan 10a, `single` only; `multi` with a framework class library comes in 10b).
 *
 * The C# name of the project is the PascalCase of its artifact id (`cs-defaults-single` → `CsDefaultsSingle`): the
 * solution file, the test project and the root namespace use it. The test project lives in `tests/<Name>.Tests/`, and
 * its `RootNamespace` is `<Name>`, so the namespace of every class follows its folder (`<Name>.Pages`,
 * `<Name>.Tests.Web`).
 */
import type { ResolvedProject } from '@fb/engine';

export interface CsLayout {
  /** The PascalCase name: the root namespace and the prefix of the solution and project names. */
  name: string;
  /** The solution file (`<Name>.slnx`). */
  solution: string;
  /** The test project's name (`<Name>.Tests`), its folder (`tests/<Name>.Tests`) and its project file. */
  testsProject: string;
  testsDir: string;
  testsCsproj: string;
}

/**
 * Simple names the root namespace must not take (QA 10a M-1/M-2). A C# simple name resolves to the enclosing namespaces
 * before the usings, so a project named `Task` makes every `Task` in its code the namespace `Task` (CS0118), and
 * `Serilog`, `Logging`, `Path` or `User` break the build the same way. The set holds every type, namespace root and
 * qualifier the C# templates use by its simple name (a generator test keeps it complete) and the everyday types of the
 * implicit usings and NUnit that the user's own tests are likely to name.
 */
export const CS_RESERVED_NAMES: ReadonlySet<string> = new Set([
  'Action', 'Activator', 'Allure', 'AllureApi', 'AllureNUnit', 'ApiBaseTest', 'AppContext', 'ArgumentNullException',
  'AriaRole', 'Array', 'Assert', 'Attribute', 'AwesomeAssertions', 'BasePage', 'BaseTest', 'Bogus', 'Boolean',
  'BrowserNewContextOptions', 'Byte', 'CancellationToken', 'CancellationTokenSource', 'Category', 'Char',
  'ConfigurationBuilder', 'Console', 'Contains', 'Context', 'Convert', 'CultureInfo', 'DateTime', 'DateTimeOffset',
  'Decimal', 'DemoServer', 'Description', 'Dictionary', 'Directory', 'Does', 'DotNetEnv', 'Double', 'Email', 'Encoding',
  'Enumerable', 'Env', 'Environment', 'Exception', 'Explicit', 'Factory', 'Faker', 'File', 'FullPage', 'Func', 'Guid',
  'Has', 'HashSet', 'Height', 'HomePage', 'HttpClient', 'HttpListener', 'HttpListenerContext', 'HttpListenerException',
  'HttpListenerResponse', 'HttpRequestException', 'HttpStatusCode', 'IAPIRequestContext', 'IAPIResponse', 'IDisposable', 'IEnumerable',
  'ILocator', 'ILogger', 'IPAddress', 'IPage', 'Ignore', 'Instance', 'Int32', 'Int64', 'Interlocked',
  'InvalidDataException', 'InvalidOperationException', 'Is', 'JsonException', 'JsonNode', 'JsonNodeOptions',
  'JsonObject', 'JsonOptions', 'JsonSerializer', 'JsonSerializerDefaults', 'JsonSerializerOptions', 'Lazy', 'List',
  'Locale', 'Log', 'LogLevel', 'LoggerConfiguration', 'LoggerMessage', 'Logging', 'LoginForm', 'LoginLink', 'LoginPage',
  'LoginSteps', 'Math', 'Message', 'Microsoft', 'NUnit', 'NonParallelizable', 'Nullable', 'Object', 'OneTimeSetUp',
  'OneTimeTearDown', 'Order', 'Page', 'PageTest', 'Pages', 'Parallelizable', 'Password', 'Path', 'Playwright',
  'PlaywrightException', 'PlaywrightTest', 'PlaywrightUsersClient', 'Prefix', 'Random', 'Request', 'RestClient', 'RestClientFactory',
  'RestClientOptions', 'RestRequest', 'RestResponse', 'RestSharp', 'Retry', 'RollingInterval', 'SHA256', 'Screenshots', 'Serilog',
  'SerilogLoggerFactory', 'SetUp', 'SetUpFixture', 'SharedClient', 'Snapshots', 'Sources', 'Stream', 'StreamReader', 'StreamWriter',
  'String', 'StringComparer', 'StringComparison', 'Submit', 'System', 'T', 'Task', 'TcpListener', 'TearDown', 'Test',
  'TestCase', 'TestCaseData', 'TestCaseSource', 'TestContext', 'TestDataLoader', 'TestFixture', 'TestRun',
  'TestSettings', 'TestStatus', 'Thread', 'Throws', 'TimeSpan', 'Timeout', 'TimeoutException', 'Type', 'UnsafeFileNameChars', 'Uri', 'UriKind', 'User',
  'UserBuilder', 'Username', 'UsersClient', 'UsersFromJson', 'Values', 'Version', 'ViewportSize',
  // The databases (plan 10d).
  'AdoUserRepository', 'ArgumentException', 'ConnectionMultiplexer', 'Create', 'CreateIndexModel', 'CreateIndexOptions',
  'Dapper', 'DapperUserRepository', 'Database', 'DatabaseMigrator', 'DbCommand', 'DbConnection',
  'DbConnectionStringBuilder', 'DbContainers', 'DbContext', 'DbContextOptions', 'DbContextOptionsBuilder',
  'DbException', 'DbProviderFactory', 'DbSet', 'DbUp', 'Delete', 'DeployChanges', 'DisplayName', 'DocumentDatabase',
  'DotNet', 'EfOptions', 'EfUserRepository', 'Expiration', 'FluentMigrator', 'FromJson', 'IContainer', 'IDatabase',
  'IMigrationRunner', 'IMongoCollection', 'IMongoDatabase', 'IReadOnlyList', 'IsNullOrEmpty', 'IUserRepository',
  'KeyValueStore', 'Lock', 'MariaDbBuilder', 'MariaDbContainer', 'MariaDbServer', 'Migration', 'ModelBuilder',
  'MongoClient', 'MongoDB', 'MongoDbBuilder', 'MongoDbContainer', 'MongoDbServer', 'MongoUrl', 'MongoUserStore',
  'MongoWriteException', 'MsSqlBuilder', 'MsSqlContainer', 'MsSqlServer', 'MySqlBuilder', 'MySqlConnector',
  'MySqlConnectorFactory', 'MySqlContainer', 'MySqlServer', 'Npgsql', 'NpgsqlFactory', 'Oracle', 'OracleBuilder',
  'OracleClientFactory', 'OracleContainer', 'OracleServer', 'PostgreSqlBuilder', 'PostgreSqlContainer',
  'PostgreSqlServer', 'PropertyNames', 'RandomNumberGenerator', 'RedisBuilder', 'RedisContainer', 'RedisServer',
  'SchemaGate', 'SchemaReady', 'SemaphoreSlim', 'ServerErrorCategory', 'ServiceCollection', 'Session',
  'SqlClientFactory', 'SqlDatabase', 'SqliteFactory', 'StackExchange', 'Started', 'Targets', 'TContext',
  'Testcontainers', 'TestFixtureData', 'TestFixtureSource', 'ToJson', 'UpgradeEngineBuilder', 'UserRow',
  'UsersDbContext', 'UsersSchema',
]);

/** The suffix of a name in {@link CS_RESERVED_NAMES}: `task` → `TaskFramework`. */
export const CS_RESERVED_SUFFIX = 'Framework';

/**
 * `cs-defaults-single` → `CsDefaultsSingle`; a part that starts with a digit keeps it (`web-2-api` → `Web2Api`); a name
 * in {@link CS_RESERVED_NAMES} gets the suffix `Framework` (`task` → `TaskFramework`, `test-context` →
 * `TestContextFramework`).
 */
export function csNameOf(artifactId: string): string {
  const name = artifactId
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== '')
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join('');
  // A namespace cannot start with a digit; the artifact id pattern already forbids it, this keeps the helper total.
  const valid = /^[A-Za-z]/.test(name) ? name : `Project${name}`;
  return CS_RESERVED_NAMES.has(valid) ? `${valid}${CS_RESERVED_SUFFIX}` : valid;
}

export function csLayoutOf(resolved: ResolvedProject): CsLayout {
  const name = csNameOf(resolved.project.artifactId);
  const testsProject = `${name}.Tests`;
  const testsDir = `tests/${testsProject}`;
  return { name, solution: `${name}.slnx`, testsProject, testsDir, testsCsproj: `${testsDir}/${testsProject}.csproj` };
}
