/**
 * Where the files of a C# project go (plan 10a `single`, plan 10b `multi`).
 *
 * The C# name of the project is the PascalCase of its artifact id (`cs-defaults-single` → `CsDefaultsSingle`): the
 * solution file, the projects and the root namespace use it. Every project's `RootNamespace` is `<Name>`, so the
 * namespace of every class follows its folder (`<Name>.Pages`, `<Name>.Tests.Web`) whichever project holds it.
 *
 * - `single`: one test project `tests/<Name>.Tests/` holds everything.
 * - `multi`: the framework code (settings, pages, steps, API clients, data, the demo application, logging) is the class
 *   library `src/<Name>.Framework/` (with the protocol clients and the `.proto` files of plan 10c and the database code
 *   of plan 10d); the tests are split into `tests/<Name>.Web.Tests/` (browser and end-to-end tests, with web tests),
 *   `tests/<Name>.Api.Tests/` (API tests, with an API client, the service-level protocol tests, with a protocol that is
 *   not a browser one, and the database tests, with a database: R-C251) and `tests/<Name>.Mobile.Tests/` (the mobile
 *   tests, with the mobile step; plan 10g), or one `tests/<Name>.Tests/` without any of them. With Reqnroll the features,
 *   step definitions, hooks and the remaining test classes are one `tests/<Name>.Tests/` (plan 10g). Each test project references the framework. The
 *   templates still write every file under `{{tests}}`; {@link csRouteOf} moves it to its project.
 */
import type { ResolvedProject } from '@fb/engine';
import { CS_DB_RESERVED_NAMES } from './db-names.ts';
import { CS_RESERVED_NAMES_10F } from './reserved-names-10f.ts';
import { CS_RESERVED_NAMES_10G } from './reserved-names-10g.ts';
import { CS_RESERVED_NAMES_V3 } from './reserved-names-v3.ts';

/** A project of the solution: the framework library or a test project. */
export interface CsProject {
  /**
   * `framework`; `web`, `api` and `mobile` (multi without Reqnroll); `tests` (the one test project of single, of multi
   * with Reqnroll, or of multi without web, API and mobile tests).
   */
  role: 'framework' | 'tests' | 'web' | 'api' | 'mobile';
  name: string;
  dir: string;
  csproj: string;
}

export interface CsLayout {
  /** The PascalCase name: the root namespace and the prefix of the solution and project names. */
  name: string;
  /** The solution file (`<Name>.slnx`). */
  solution: string;
  /**
   * The main test project's name, folder and project file: the only one with `single`; with `multi` the web tests (or,
   * without web tests, the API tests), whose build output holds `playwright.ps1` and the reports the README names.
   */
  testsProject: string;
  testsDir: string;
  testsCsproj: string;
  multi: boolean;
  /** The folder of the framework code: `src/<Name>.Framework` with `multi`, the test project with `single`. */
  frameworkDir: string;
  /** Every project of the solution, the framework library first (`multi` only), then the test projects. */
  projects: CsProject[];
}

/**
 * Simple names the root namespace must not take (QA 10a M-1/M-2). A C# simple name resolves to the enclosing namespaces
 * before the usings, so a project named `Task` makes every `Task` in its code the namespace `Task` (CS0118), and
 * `Serilog`, `Logging`, `Path` or `User` break the build the same way. The set holds every type, namespace root and
 * qualifier the C# templates use by its simple name (a generator test keeps it complete) and the everyday types of the
 * implicit usings and NUnit that the user's own tests are likely to name.
 */
export const CS_RESERVED_NAMES: ReadonlySet<string> = new Set([
  'A', 'AccessToken', 'AccessTokenResponse', 'Acks', 'Action', 'Activator', 'Active', 'AdminClientBuilder',
  'AdminClientConfig', 'AggregateException', 'AllowHttp', 'Allure', 'AllureApi', 'AllureNUnit', 'Amazon',
  'AmazonSecretsManagerClient', 'AmazonSecretsManagerConfig', 'AmazonServiceException', 'ApiBaseTest', 'ApiServices',
  'AppContext', 'ArgumentException', 'ArgumentNullException', 'AriaRole', 'Array', 'AssemblyCleanup', 'AssemblyFixture',
  'AssemblyInitialize', 'Assert', 'AssertionException', 'Assertions', 'Attribute', 'Audience', 'Auth0',
  'Auth0TokenClient', 'AuthenticationApiClient', 'AuthenticationFailedException', 'AuthenticationHeaderValue',
  'AuthException', 'AuthProviders', 'AuthSettings', 'AutoFixture', 'AutomaticRecoveryEnabled', 'AutoOffsetReset',
  'Avro', 'AvroCodec', 'AvroException', 'AwesomeAssertions', 'AWSCredentials', 'AwsSecretsSettings', 'AwsSecretStore',
  'Azure', 'AzureKeyVaultSecretStore', 'BackoffType', 'BasePage', 'BaseTest', 'BasicAWSCredentials', 'BasicProperties',
  'BearerTokenHandler', 'BinaryDecoder', 'BinaryEncoder', 'BirthDate', 'BlockingCallback', 'Body', 'Bogus', 'Boolean',
  'Browser', 'BrowserNewContextOptions', 'BrowserStack', 'BrowserType', 'BrowserTypeConnectOptions', 'By', 'Byte',
  'CamelCaseNamingConvention', 'CamelCasePropertyNamesContractResolver', 'CancellationToken',
  'CancellationTokenRegistration', 'CancellationTokenSource', 'Category', 'Char', 'Check', 'Checked', 'ChromeDriver',
  'ChromeOptions', 'ChromiumOptions', 'CiVariables', 'ClassCleanup', 'ClassInitialize', 'Client',
  'ClientCredentialsTokenRequest', 'ClientId', 'ClientProvidedName', 'ClientSecret', 'ClientWebSocket', 'CloudBrowser',
  'Clouds', 'CollectionAssert', 'ConcurrentDictionary', 'ConcurrentQueue', 'ConfidentialClientApplicationBuilder',
  'ConfigurationBuilder', 'Configure', 'ConfigureAwaitOptions', 'Confluent', 'ConnectionFactory', 'Console',
  'ConsoleTarget', 'ConsumerBuilder', 'ConsumerConfig', 'ConsumeResult', 'ContainerBuilder', 'Contains', 'ContentType',
  'Context', 'Convert', 'CookieEcho', 'CreateContainerParameters', 'CreateSecretRequest', 'CreateTopicReport',
  'CreateTopicsException', 'CreateTopicsOptions', 'CsvHelper', 'CsvReader', 'CsvTestData', 'Ct', 'CultureInfo',
  'DashManifest', 'DashRepresentation', 'DataRow', 'DateTime', 'DateTimeOffset', 'Decimal', 'Default',
  'DefaultAzureCredential', 'DefaultWait', 'Delay', 'DelayBackoffType', 'DelegatingHandler', 'DeleteTopicsException',
  'DeleteTopicsOptions', 'DeliveryMode', 'DeliveryModes', 'DemoServer', 'Description', 'DeserializerBuilder',
  'DevServer', 'Dictionary', 'Directory', 'DirectoryPath', 'DiscoveryDocumentRequest', 'DiscoveryDocumentResponse',
  'Docker', 'DockerRuntime', 'DockerUnavailableException', 'Does', 'DotNet', 'DotNetEnv', 'Double', 'Driver',
  'DriverFactory', 'DriverOptions', 'Duende', 'DynamicData', 'EdgeDriver', 'EdgeOptions', 'Email', 'EnableAutoCommit',
  'EnableIdempotence', 'Encoding', 'Ended', 'Endpoints', 'Entered', 'EntraTokenClient', 'Enumerable', 'Env', 'Envelope',
  'Environment', 'EnvironmentVariables', 'Error', 'ErrorApiException', 'ErrorCode', 'Eventually', 'ExcelTestData',
  'Exception', 'ExecutionScope', 'ExpectedConditions', 'Explicit', 'Fact', 'Factory', 'Fake', 'FakeCredential', 'Faker',
  'FastPoll', 'FhirClient', 'FhirClientSettings', 'FhirJson', 'FhirOperationException', 'File', 'FileInfo', 'FilePath',
  'FileTarget', 'FirefoxDriver', 'FirefoxOptions', 'FixedHttpClientFactory', 'FixedTokens', 'Fixture', 'FlakyHandler',
  'FluentActions', 'FormatException', 'FullPage', 'Func', 'GC', 'GeneratedRegex', 'GenericDatumReader',
  'GenericDatumWriter', 'GenericRecord', 'Get', 'GetSecretValueRequest', 'GetSecretValueResponse', 'GetUserRequest',
  'Given', 'Google', 'GraphQlClient', 'GraphQlResponse', 'GroupId', 'Grpc', 'GrpcChannel', 'GrpcStubServer', 'Guid',
  'Has', 'HashSet', 'Height', 'Hl7', 'HlsPlaylist', 'HlsSegment', 'HlsVariant', 'HomePage', 'Http', 'HttpClient',
  'HttpClientAuthenticationConnection', 'HttpClientFactory', 'HttpClientHandler', 'HttpClientTransport',
  'HttpCommandExecutor', 'HttpContext', 'HttpListener', 'HttpListenerContext', 'HttpListenerException',
  'HttpListenerResponse', 'HttpMessageHandler', 'HttpMethod', 'HttpMethods', 'HttpProtocols', 'HttpRequestException',
  'HttpRequestMessage', 'HttpResponse', 'HttpResponseMessage', 'HttpRetryStrategyOptions',
  'HttpStandardResilienceOptions', 'HttpStatusCode', 'HttpUsersClient', 'HumanName', 'IAdminClient',
  'IAmazonSecretsManager', 'IAPIRequestContext', 'IAPIResponse', 'IApiResponse', 'IAsyncDisposable', 'IAsyncLifetime',
  'IBrowser', 'IBrowserType', 'IClientConfig', 'IConfidentialClientApplication', 'IConsumerContext', 'IDeserializer',
  'IDictionary', 'IDisposable', 'IEnumerable', 'Ignore', 'IHttpClientBuilder', 'IHttpClientFactory',
  'IJavaScriptExecutor', 'ILocator', 'ILogger', 'ILoggerFactory', 'IMsalHttpClientFactory', 'Inconclusive', 'Inf',
  'InlineData', 'Instance', 'Int32', 'Int64', 'Interlocked', 'InvalidDataException', 'InvalidOperationException',
  'IPactBuilderV4', 'IPAddress', 'IPage', 'IReadOnlyDictionary', 'IReadOnlyList', 'Is', 'ISecretStore', 'ISerializer',
  'IServiceCollection', 'Issuer', 'IssuerOf', 'ITakesScreenshot', 'ITestOutputHelper', 'ITokenClient', 'IUsersApi',
  'IVaultClient', 'IWebDriver', 'IWebElement', 'IWebSocketRoute', 'JsonArray', 'JsonContent', 'JsonConvert',
  'JsonDocument', 'JsonElement', 'JsonEncodedText', 'JsonException', 'JsonFormatter', 'JsonMessageSerializer',
  'JsonNet', 'JsonNode', 'JsonNodeOptions', 'JsonObject', 'JsonOptions', 'JsonParser', 'JsonSchema', 'JsonSerializable',
  'JsonSerializationException', 'JsonSerializer', 'JsonSerializerContext', 'JsonSerializerDefaults',
  'JsonSerializerOptions', 'JsonSerializerSettings', 'JsonSourceGenerationOptions', 'JsonValueKind', 'JToken',
  'Justification', 'KafkaSettings', 'KafkaTopic', 'KeycloakBuilder', 'KeyVaultSecret', 'Layout', 'Lazy', 'Lines',
  'List', 'Locale', 'LocalHosts', 'Log', 'LoggerConfiguration', 'LoggerFactory', 'LoggerMessage', 'Logging',
  'LoggingConfiguration', 'LoginForm', 'LoginLink', 'LoginPage', 'LoginSteps', 'LogLevel', 'Longest', 'ManualClock',
  'ManualResetEventSlim', 'Master', 'Match', 'Math', 'MaxErrorRetry', 'MaxRetryAttempts', 'Media',
  'MediaTypeWithQualityHeaderValue', 'MemberData', 'MemoryStream', 'Message', 'MessageComponentType',
  'MessageTimeoutMs', 'Microsoft', 'MiniExcelLib', 'MiniExcelV2', 'ModelInfo', 'Mount', 'Mpd', 'MsalClientException',
  'MsalServiceException', 'MyHttpClientProviderFunc', 'Name', 'Namespace', 'NewProperties', 'Newtonsoft', 'NJsonSchema',
  'NLog', 'NonParallelizable', 'NoSuchElementException', 'NotFound', 'Null', 'Nullable', 'NullValueHandling',
  'NumPartitions', 'NUnit', 'Object', 'OidcTokenClient', 'OK', 'OneTimeSetUp', 'OneTimeTearDown', 'OpenBao', 'OpenQA',
  'OperatingSystem', 'OperationCanceledException', 'Options', 'Order', 'OrderLine', 'OtherRoles', 'Pact', 'PactConfig',
  'PactNet', 'PactVerifier', 'PactVerifierConfig', 'Page', 'Pages', 'PageTest', 'Parallelizable', 'Parallelize',
  'Parameters', 'Password', 'PasswordTokenRequest', 'Path', 'PathOnly', 'Patient', 'Patient1', 'Playwright',
  'PlaywrightException', 'PlaywrightServer', 'PlaywrightTest', 'PlaywrightTraces', 'PlaywrightUsersClient', 'Policy', 'Polly', 'Post',
  'PostProcessHttpClientHandlerAction', 'PredicateBuilder', 'Prefix', 'Presets', 'ProducerBuilder', 'ProducerConfig',
  'Property', 'Provider', 'ProviderPreset', 'Qase', 'QaseIds', 'QaseIdsAttribute', 'Quantity', 'RabbitMQ',
  'RabbitMqSettings', 'Random', 'RandomNumberGenerator', 'Read', 'ReadOnlySpan', 'RecordSchema', 'Refit', 'Refusals',
  'Regex', 'RegexOptions', 'RegionEndpoint', 'Regions', 'Registered', 'RemoteWebDriver', 'Reordered',
  'ReplicationFactor', 'ReportPortal', 'ReportPortalSends', 'Request', 'RequestedConnectionTimeout', 'RequestFailedException', 'Requests',
  'RequestTimeout', 'ResilienceHandler', 'ResiliencePipelineBuilder', 'Resource', 'ResourceFormat',
  'ResourceOwnerTokenRequest', 'Response', 'ResponseErrorType', 'RestClient', 'RestClientFactory', 'RestClientOptions',
  'RestRequest', 'RestResponse', 'RestSharp', 'ResultFiles', 'Retry', 'RetryFact', 'RetryStrategyOptions',
  'RetryTheory', 'RollingInterval', 'RpcException', 'SauceLabs', 'SaveOptions', 'Schema', 'Schemas', 'SchemaValidator',
  'Scope', 'Screenshot', 'ScreenshotImageFormat', 'Screenshots', 'Secret', 'SecretClient', 'SecretClientOptions',
  'SecretException', 'SecretString', 'SecretValues', 'Selenium', 'SeleniumGrid', 'SemaphoreSlim',
  'SerializationContext', 'Serilog', 'SerilogLoggerFactory', 'ServerCallContext', 'ServiceCollection',
  'ServiceProvider', 'ServiceProviderOptions', 'Services', 'Settings', 'SetUp', 'SetUpFixture', 'SHA256',
  'SharedClient', 'ShortNames', 'Should', 'Snapshooter', 'Snapshot', 'Snapshots', 'SoapClient', 'SoapFaultException',
  'SocketError', 'SocketException', 'SocketsHttpHandler', 'Sources', 'Status', 'StatusCode', 'StatusCodes',
  'SteppingTime', 'Stopwatch', 'Stream', 'StreamInf', 'StreamReader', 'StreamWriter', 'String', 'StringComparer',
  'StringComparison', 'StringContent', 'StringSplitOptions', 'StubCount', 'StubHttpHandler', 'StubHttpServer',
  'StubUserService', 'Submit', 'SubmitButton', 'SuppressMessage', 'System', 'T', 'TargetDurationTag', 'Task',
  'TaskCompletionSource', 'TaskContinuationOptions', 'TaskCreationOptions', 'TaskScheduler', 'TcpClient', 'TcpListener',
  'TearDown', 'Test', 'TestCase', 'TestCaseData', 'TestCaseSource', 'TestCategory', 'TestClass', 'TestCleanup',
  'Testcontainers', 'TestcontainersSettings', 'TestContext', 'TestDataLoader', 'TestFixture', 'TestInitialize',
  'TestMethod', 'TestMuAi', 'TestOutcome', 'TestResult', 'TestRun', 'TestRunHooks', 'TestSettings', 'TestState',
  'TestStatus', 'TException', 'TextWebSocket', 'Theory', 'TheoryData', 'Thread', 'Throws', 'Timeout',
  'TimeoutException', 'TimeoutRejectedException', 'TimeProvider', 'TimeSpan', 'Token', 'TokenAuthMethodInfo',
  'TokenCache', 'TokenCredential', 'TokenRequestContext', 'TokenUrl', 'TopicSpecification', 'Trait', 'TService', 'Type',
  'TypeNameHandling', 'UnitTestOutcome', 'Unknown', 'UnreachableException', 'UnsafeFileNameChars', 'Uri', 'UriBuilder',
  'UriComponents', 'UriFormat', 'UriKind', 'UriSchemeWss', 'Url', 'User', 'UserBuilder', 'UserEvent', 'UserName',
  'Username', 'UserReply', 'UserSchema', 'UsersClient', 'UsersContract', 'UserService', 'UsersFromCsv', 'UsersFromJson',
  'UsersFromYaml', 'UsersJsonContext', 'ValidateOnBuild', 'ValidationError', 'ValidationErrorKind', 'Value',
  'ValueContext', 'Values', 'ValueTask', 'ValueWebSocketReceiveResult', 'VaultApiException', 'VaultClient',
  'VaultClientSettings', 'VaultSecretStore', 'VaultServiceTimeout', 'VaultSettings', 'VaultSharp', 'Version',
  'ViewportSize', 'Wait', 'WebApplication', 'WebApplicationOptions', 'WebDriver', 'WebDriverException', 'WebDriverWait',
  'WebSocketCloseStatus', 'WebSocketError', 'WebSocketException', 'WebSocketMessageType', 'WebSocketState',
  'WebUtility', 'WireMock', 'WireMockServer', 'Workers', 'XAttribute', 'XDocument', 'XElement', 'XmlConvert',
  'XNamespace', 'Xunit', 'Xunit3', 'YamlDotNet', 'YamlTestData',
  ...CS_RESERVED_NAMES_10F,
  ...CS_RESERVED_NAMES_10G,
  ...CS_RESERVED_NAMES_V3,
]);

/** The suffix of a name in {@link CS_RESERVED_NAMES}: `task` → `TaskFramework`. */
export const CS_RESERVED_SUFFIX = 'Framework';

/**
 * `cs-defaults-single` → `CsDefaultsSingle`; a part that starts with a digit keeps it (`web-2-api` → `Web2Api`); a name
 * in {@link CS_RESERVED_NAMES} gets the suffix `Framework` (`task` → `TaskFramework`, `test-context` →
 * `TestContextFramework`), and so does a name in `extraReserved` (the names of the chosen steps, as
 * CS_DB_RESERVED_NAMES).
 */
export function csNameOf(artifactId: string, extraReserved: ReadonlySet<string> = new Set()): string {
  const name = artifactId
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part !== '')
    .map((part) => part[0]!.toUpperCase() + part.slice(1))
    .join('');
  // A namespace cannot start with a digit; the artifact id pattern already forbids it, this keeps the helper total.
  const valid = /^[A-Za-z]/.test(name) ? name : `Project${name}`;
  return CS_RESERVED_NAMES.has(valid) || extraReserved.has(valid) ? `${valid}${CS_RESERVED_SUFFIX}` : valid;
}

const project = (role: CsProject['role'], name: string, folder: 'src' | 'tests'): CsProject => ({
  role,
  name,
  dir: `${folder}/${name}`,
  csproj: `${folder}/${name}/${name}.csproj`,
});

const stepChosen = (resolved: ResolvedProject, step: string): boolean => resolved.options.some(({ option }) => option.step === step);

/** A protocol whose tests talk to a service, not to a browser page (Playwright WebSocket is a web test). */
const serviceProtocolChosen = (resolved: ResolvedProject): boolean =>
  resolved.options.some(({ option }) => option.step === 'protocols' && option.module !== 'ui');

export function csLayoutOf(resolved: ResolvedProject): CsLayout {
  const name = csNameOf(resolved.project.artifactId, stepChosen(resolved, 'db') ? CS_DB_RESERVED_NAMES : undefined);
  const multi = resolved.structure === 'multi';
  // Reqnroll keeps every feature and its step definitions in one test project (the bindings of one assembly).
  const reqnroll = resolved.options.some(({ option }) => option.id === 'reqnroll');
  const projects: CsProject[] = [];
  if (multi) {
    projects.push(project('framework', `${name}.Framework`, 'src'));
    if (!reqnroll) {
      if (stepChosen(resolved, 'web')) projects.push(project('web', `${name}.Web.Tests`, 'tests'));
      if (stepChosen(resolved, 'api') || serviceProtocolChosen(resolved) || stepChosen(resolved, 'db')) {
        projects.push(project('api', `${name}.Api.Tests`, 'tests'));
      }
      if (stepChosen(resolved, 'mobile')) projects.push(project('mobile', `${name}.Mobile.Tests`, 'tests'));
    }
  }
  if (projects.length <= 1) projects.push(project('tests', `${name}.Tests`, 'tests'));
  const main = projects.find((p) => p.role !== 'framework')!;
  return {
    name,
    solution: `${name}.slnx`,
    testsProject: main.name,
    testsDir: main.dir,
    testsCsproj: main.csproj,
    multi,
    frameworkDir: projects[0]!.dir,
    projects,
  };
}

/** The test projects of a layout, the main one first. */
export const csTestProjects = (layout: CsLayout): CsProject[] => layout.projects.filter((p) => p.role !== 'framework');

/**
 * The files every test project gets its own copy of with `multi`: the run settings, the Allure and ReportPortal settings, the
 * MSTest assembly settings and the hooks around the run.
 */
const PER_TEST_PROJECT = new Set(['.runsettings', 'allureConfig.json', 'ReportPortal.json', 'MSTestSettings.cs', 'Support/TestRunHooks.cs']);

/**
 * The project folders a file of the test project templates (`rel`: its path under `{{tests}}`) goes to: always the test
 * project with `single`; with `multi` the web tests get the browser and end-to-end tests and their base test, the API
 * tests the API, protocol and database tests and the API base test, the mobile tests the mobile tests, the main test
 * project the other tests and the Reqnroll features, bindings and settings, every test project its own run settings and
 * hooks, and the framework library everything else.
 */
export function csRouteOf(layout: CsLayout, rel: string): string[] {
  if (!layout.multi) return [layout.testsDir];
  const tests = csTestProjects(layout);
  const dirOf = (role: CsProject['role']): string => (tests.find((p) => p.role === role) ?? tests[0]!).dir;
  if (PER_TEST_PROJECT.has(rel)) return tests.map((p) => p.dir);
  if (/^Tests\/(Web|E2e)\//.test(rel) || /^Support\/(BaseTest|ResultFiles|PlaywrightTraces)\.cs$/.test(rel)) return [dirOf('web')];
  if (/^Tests\/(Api|Protocols|Db)\//.test(rel) || rel === 'Support/ApiBaseTest.cs') return [dirOf('api')];
  if (rel.startsWith('Tests/Mobile/')) return [dirOf('mobile')];
  if (rel.startsWith('Tests/') || REQNROLL_TESTS.test(rel)) return [layout.testsDir];
  return [layout.frameworkDir];
}

/** The files of Reqnroll that belong to its test project: the features, their bindings and its configuration. */
const REQNROLL_TESTS = /^(Features|StepDefinitions|Hooks)\/|^reqnroll\.json$/;

/**
 * The files of the test project templates that Reqnroll replaces (plan 10g, R-C209): the hooks around the run (its
 * `[BeforeTestRun]` hooks instead), the base classes of the browser and Playwright API tests (its scenario hooks instead)
 * with every test class that derives from them, the classes whose checks its features make (the settings and the users
 * API) and the mobile tests. The other test classes (databases, protocols, infrastructure, utilities, ...) stay: the
 * runner runs them next to the scenarios.
 */
const REQNROLL_REPLACES =
  /^(Tests\/(Web|E2e|Mobile)\/.+|Tests\/ConfigTests\.cs|Tests\/Api\/(Playwright)?UsersApiTests\.cs|Tests\/Nonfunctional\/(Accessibility|Visual)Tests\.cs|Support\/(BaseTest|ApiBaseTest|TestRunHooks)\.cs)$/;

export const csReqnrollReplaces = (rel: string): boolean => REQNROLL_REPLACES.test(rel);
