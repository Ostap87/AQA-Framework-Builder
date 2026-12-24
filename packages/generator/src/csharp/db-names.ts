/**
 * The simple names the database code of a C# project uses (plan 10d): its own types, the types of the drivers,
 * Dapper, EF Core, the migration tools and Testcontainers, and the qualifiers. They are reserved for the root namespace
 * (as CS_RESERVED_NAMES in layout.ts) only when the project chooses a db option (QA 10d L-6), so a project named
 * `Database`, `Session` or `Create` without a database keeps its name.
 */
export const CS_DB_RESERVED_NAMES: ReadonlySet<string> = new Set([
  'AdoUserRepository', 'ArgumentException', 'ConnectionMultiplexer', 'Create', 'CreateIndexModel', 'CreateIndexOptions',
  'Dapper', 'DapperUserRepository', 'Database', 'DatabaseMigrator', 'DbCommand', 'DbConnection',
  'DbConnectionStringBuilder', 'DbContainers', 'DbContext', 'DbContextOptions', 'DbContextOptionsBuilder',
  'DbException', 'DbProviderFactory', 'DbSet', 'DbUp', 'Delete', 'DeployChanges', 'DisplayName', 'DocumentDatabase',
  'DotNet', 'EfOptions', 'EfUserRepository', 'Expiration', 'FluentMigrator', 'FromJson', 'GeneratedRegex', 'IContainer',
  'IDatabase', 'IMigrationRunner', 'IMongoCollection', 'IMongoDatabase', 'IReadOnlyList', 'IsNullOrEmpty',
  'IUserRepository', 'KeyValueStore', 'Lock', 'MariaDbBuilder', 'MariaDbContainer', 'MariaDbServer', 'Migration',
  'ModelBuilder', 'MongoClient', 'MongoDB', 'MongoDbBuilder', 'MongoDbContainer', 'MongoDbServer', 'MongoUrl',
  'MongoUserStore', 'MongoWriteException', 'MsSqlBuilder', 'MsSqlContainer', 'MsSqlServer', 'MySqlBuilder',
  'MySqlConnector', 'MySqlConnectorFactory', 'MySqlContainer', 'MySqlServer', 'Npgsql', 'NpgsqlFactory', 'Oracle',
  'OracleBuilder', 'OracleClientFactory', 'OracleContainer', 'OracleServer', 'PostgreSqlBuilder', 'PostgreSqlContainer',
  'PostgreSqlServer', 'PropertyNames', 'RandomNumberGenerator', 'RedisBuilder', 'RedisContainer', 'RedisServer',
  'Regex', 'RegexOptions', 'SchemaGate', 'SchemaReady', 'SemaphoreSlim', 'ServerErrorCategory', 'ServiceCollection',
  'Session', 'SqlClientFactory', 'SqlDatabase', 'SqliteFactory', 'StackExchange', 'Started', 'Targets', 'TContext',
  'Testcontainers', 'TestFixtureData', 'TestFixtureSource', 'ToJson', 'UpgradeEngineBuilder', 'UserRow',
  'UsersDbContext', 'UsersSchema',
  // The xUnit v3 and MSTest database tests and the cancellable helpers (R-C250..R-C255).
  'AggregateException', 'AttributeTargets', 'AttributeUsage', 'CommandDefinition', 'ConditionBaseAttribute',
  'ConditionMode', 'DockerRun', 'DockerRunAttribute', 'Enabled', 'IAsyncDisposable', 'IgnoreMessage', 'TestDataRow',
  'TheoryDataRow',
  // The loopback ports of the containers and their binding test (R-C258).
  'CreateContainerParameters', 'Docker', 'TestcontainersSettings',
  // The schema gate of the repository tests (R-C261).
  'OnceGate',
]);
