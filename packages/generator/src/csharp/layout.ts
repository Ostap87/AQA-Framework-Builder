/**
 * Where the files of a C# project go (plan 10a `single`, plan 10b `multi`).
 *
 * The C# name of the project is the PascalCase of its artifact id (`cs-defaults-single` → `CsDefaultsSingle`): the
 * solution file, the projects and the root namespace use it. Every project's `RootNamespace` is `<Name>`, so the
 * namespace of every class follows its folder (`<Name>.Pages`, `<Name>.Tests.Web`) whichever project holds it.
 *
 * - `single`: one test project `tests/<Name>.Tests/` holds everything.
 * - `multi`: the framework code (settings, pages, steps, API clients, data, the demo application, logging) is the class
 *   library `src/<Name>.Framework/` (with the protocol clients and the `.proto` files of plan 10c); the tests are split
 *   into `tests/<Name>.Web.Tests/` (browser and end-to-end tests, with web tests) and `tests/<Name>.Api.Tests/` (API
 *   tests, with an API client, and the service-level protocol tests, with a protocol that is not a browser one), or one
 *   `tests/<Name>.Tests/` without either. Each test project references the framework. The templates still write every
 *   file under `{{tests}}`; {@link csRouteOf} moves it to its project.
 */
import type { ResolvedProject } from '@fb/engine';

/** A project of the solution: the framework library or a test project. */
export interface CsProject {
  /** `framework`; `web` and `api` (multi); `tests` (the one test project of single, or multi without web and API). */
  role: 'framework' | 'tests' | 'web' | 'api';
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
  'A', 'Acks', 'Action', 'Activator', 'Active', 'AdminClientBuilder', 'AdminClientConfig', 'AggregateException',
  'Allure', 'AllureApi', 'AllureNUnit', 'ApiBaseTest', 'ApiServices', 'AppContext', 'ArgumentNullException', 'AriaRole',
  'Array', 'AssemblyCleanup', 'AssemblyFixture', 'AssemblyInitialize', 'Assert', 'AssertionException', 'Attribute',
  'AutoOffsetReset', 'AutomaticRecoveryEnabled', 'Avro', 'AvroCodec', 'AvroException', 'AwesomeAssertions',
  'BackoffType', 'BasePage', 'BaseTest', 'BasicProperties', 'BinaryDecoder', 'BinaryEncoder', 'BirthDate',
  'BlockingCallback', 'Body',
  'Bogus', 'Boolean', 'Browser', 'BrowserNewContextOptions', 'By', 'Byte', 'CamelCasePropertyNamesContractResolver',
  'CancellationToken', 'CancellationTokenRegistration', 'CancellationTokenSource', 'Category', 'Char',
  'ChromeDriver', 'ChromeOptions',
  'ChromiumOptions', 'ClassCleanup', 'ClassInitialize', 'ClientProvidedName', 'ClientWebSocket', 'CollectionAssert',
  'ConcurrentDictionary', 'ConcurrentQueue', 'ConfigurationBuilder', 'Configure', 'ConfigureAwaitOptions', 'Confluent',
  'ConnectionFactory',
  'Console', 'ConsumeResult', 'ConsumerBuilder', 'ConsumerConfig', 'Contains', 'ContentType', 'Context', 'Convert',
  'CookieEcho', 'CreateTopicReport', 'CreateTopicsException', 'CreateTopicsOptions', 'CultureInfo',
  'DashManifest', 'DashRepresentation', 'DataRow', 'DateTime',
  'DateTimeOffset', 'Decimal', 'DefaultWait', 'Delay', 'DelayBackoffType', 'DeleteTopicsException',
  'DeleteTopicsOptions', 'DeliveryMode',
  'DeliveryModes', 'DemoServer', 'Description', 'Dictionary', 'Directory', 'Does', 'DotNetEnv', 'Double', 'Driver',
  'DriverFactory', 'DynamicData', 'EdgeDriver', 'EdgeOptions', 'Email', 'EnableAutoCommit', 'EnableIdempotence',
  'Encoding', 'Ended', 'Entered', 'Enumerable', 'Env', 'Envelope', 'Environment', 'Error', 'ErrorCode',
  'Eventually', 'Exception', 'ExecutionScope',
  'ExpectedConditions', 'Explicit', 'Fact', 'Factory', 'Faker', 'FastPoll', 'FhirClient', 'FhirClientSettings',
  'FhirJson', 'FhirOperationException', 'File', 'FileInfo', 'FirefoxDriver', 'FirefoxOptions', 'FlakyHandler',
  'FluentActions', 'FormatException', 'FullPage', 'Func', 'GC', 'GenericDatumReader', 'GenericDatumWriter',
  'GenericRecord', 'Get', 'GetUserRequest', 'Given', 'Google', 'GraphQlClient', 'GraphQlResponse', 'GroupId', 'Grpc',
  'GrpcChannel', 'GrpcStubServer', 'Guid', 'Has', 'HashSet', 'Height', 'Hl7', 'HlsPlaylist', 'HlsSegment', 'HlsVariant',
  'HomePage', 'Http', 'HttpClient', 'HttpContext', 'HttpListener', 'HttpListenerContext', 'HttpListenerException',
  'HttpListenerResponse', 'HttpMessageHandler', 'HttpMethod', 'HttpMethods', 'HttpProtocols', 'HttpRequestException',
  'HttpRequestMessage', 'HttpResponse', 'HttpResponseMessage', 'HttpRetryStrategyOptions',
  'HttpStandardResilienceOptions', 'HttpStatusCode', 'HttpUsersClient', 'HumanName', 'IAPIRequestContext',
  'IAPIResponse', 'IAdminClient', 'IApiResponse', 'IAsyncDisposable', 'IAsyncLifetime', 'IConsumerContext',
  'IDeserializer', 'IDisposable', 'IEnumerable', 'IHttpClientBuilder', 'IHttpClientFactory', 'IJavaScriptExecutor',
  'ILocator', 'ILogger',
  'IPAddress', 'IPactBuilderV4', 'IPage', 'IReadOnlyList', 'ISerializer', 'ITakesScreenshot', 'ITestOutputHelper',
  'IUsersApi', 'IWebDriver', 'IWebElement', 'IWebSocketRoute', 'Ignore', 'Inconclusive', 'Inf', 'InlineData',
  'Instance', 'Int32', 'Int64', 'Interlocked', 'InvalidDataException', 'InvalidOperationException', 'Is', 'JToken',
  'JsonArray', 'JsonConvert', 'JsonException', 'JsonFormatter', 'JsonMessageSerializer', 'JsonNet', 'JsonNode',
  'JsonNodeOptions', 'JsonObject', 'JsonOptions', 'JsonParser', 'JsonSchema', 'JsonSerializable',
  'JsonSerializationException', 'JsonSerializer', 'JsonSerializerContext', 'JsonSerializerDefaults',
  'JsonSerializerOptions', 'JsonSerializerSettings', 'JsonSourceGenerationOptions', 'KafkaSettings', 'KafkaTopic',
  'Lazy', 'Lines', 'List', 'Locale', 'Log', 'LogLevel', 'LoggerConfiguration', 'LoggerMessage', 'Logging', 'LoginForm',
  'LoginLink', 'LoginPage', 'LoginSteps', 'ManualResetEventSlim', 'Master', 'Match', 'Math', 'MaxRetryAttempts',
  'Media',
  'MediaTypeWithQualityHeaderValue', 'MemberData', 'MemoryStream', 'Message', 'MessageComponentType',
  'MessageTimeoutMs', 'Microsoft', 'ModelInfo', 'Mpd', 'NJsonSchema', 'NUnit', 'Name', 'NewProperties', 'Newtonsoft',
  'NoSuchElementException', 'NonParallelizable', 'NotFound', 'Null', 'NullValueHandling', 'Nullable', 'NumPartitions',
  'Object', 'OneTimeSetUp', 'OneTimeTearDown', 'OpenQA', 'OperationCanceledException', 'Options', 'Order', 'OrderLine',
  'OtherRoles', 'Pact', 'PactConfig', 'PactNet', 'PactVerifier', 'PactVerifierConfig', 'Page', 'PageTest', 'Pages',
  'Parallelizable', 'Parallelize', 'Password', 'Path', 'Patient', 'Patient1', 'Playwright', 'PlaywrightException',
  'PlaywrightTest', 'PlaywrightUsersClient', 'Polly', 'Post', 'PredicateBuilder', 'Prefix', 'ProducerBuilder',
  'ProducerConfig', 'Provider', 'Quantity', 'RabbitMQ', 'RabbitMqSettings', 'Random', 'ReadOnlySpan', 'RecordSchema',
  'Refit', 'Refusals', 'Regex', 'Registered', 'Reordered', 'ReplicationFactor', 'Request', 'RequestTimeout',
  'RequestedConnectionTimeout',
  'ResilienceHandler', 'ResiliencePipelineBuilder', 'Resource', 'ResourceFormat', 'Response', 'RestClient',
  'RestClientFactory', 'RestClientOptions', 'RestRequest', 'RestResponse', 'RestSharp', 'Retry', 'RetryFact',
  'RetryStrategyOptions', 'RetryTheory', 'RollingInterval', 'RpcException', 'SHA256', 'SaveOptions', 'Schema',
  'SchemaValidator', 'Schemas', 'Scope', 'Screenshot', 'ScreenshotImageFormat', 'Screenshots', 'Selenium',
  'SerializationContext', 'Serilog', 'SerilogLoggerFactory', 'ServerCallContext', 'ServiceCollection',
  'ServiceProvider', 'SetUp', 'SetUpFixture', 'Settings', 'SharedClient', 'Snapshots', 'SoapClient',
  'SoapFaultException', 'SocketError', 'SocketException', 'SocketsHttpHandler', 'Sources', 'Status', 'StatusCode',
  'StatusCodes', 'Stopwatch', 'Stream',
  'StreamInf',
  'StreamReader', 'StreamWriter', 'String', 'StringComparer', 'StringComparison', 'StringContent', 'StubCount',
  'StubHttpServer', 'StubUserService', 'Submit', 'SubmitButton', 'System', 'T', 'TService', 'TargetDurationTag', 'Task',
  'TaskCompletionSource', 'TaskContinuationOptions', 'TaskCreationOptions', 'TaskScheduler', 'TcpClient',
  'TcpListener', 'TearDown', 'Test', 'TestCase',
  'TestCaseData',
  'TestCaseSource', 'TestCategory', 'TestClass',
  'TestCleanup', 'TestContext', 'TestDataLoader', 'TestFixture', 'TestInitialize', 'TestMethod', 'TestOutcome',
  'TestResult', 'TestRun', 'TestRunHooks', 'TestSettings', 'TestState', 'TestStatus', 'TextWebSocket', 'Theory',
  'TheoryData', 'Thread', 'Throws', 'TimeSpan', 'Timeout', 'TimeoutException', 'TimeoutRejectedException',
  'TopicSpecification', 'Trait', 'Type', 'TypeNameHandling', 'UnitTestOutcome',
  'UnsafeFileNameChars', 'Uri',
  'UriBuilder', 'UriKind', 'Url', 'User', 'UserBuilder', 'UserEvent', 'UserReply', 'UserSchema', 'UserService',
  'Username', 'UsersClient', 'UsersContract', 'UsersFromJson', 'UsersJsonContext', 'ValidationError',
  'ValidationErrorKind', 'Value', 'ValueContext', 'ValueTask', 'ValueWebSocketReceiveResult', 'Values', 'Version',
  'ViewportSize', 'Wait', 'WebApplication', 'WebApplicationOptions', 'WebDriver', 'WebDriverException', 'WebDriverWait',
  'WebSocketCloseStatus', 'WebSocketError', 'WebSocketException', 'WebSocketMessageType', 'WebSocketState', 'WireMock',
  'WireMockServer', 'Workers', 'XAttribute', 'XDocument', 'XElement', 'XNamespace', 'XmlConvert', 'Xunit',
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
  const name = csNameOf(resolved.project.artifactId);
  const multi = resolved.structure === 'multi';
  const projects: CsProject[] = [];
  if (multi) {
    projects.push(project('framework', `${name}.Framework`, 'src'));
    if (stepChosen(resolved, 'web')) projects.push(project('web', `${name}.Web.Tests`, 'tests'));
    if (stepChosen(resolved, 'api') || serviceProtocolChosen(resolved)) projects.push(project('api', `${name}.Api.Tests`, 'tests'));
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
 * The files every test project gets its own copy of with `multi`: the run settings, the Allure settings, the MSTest
 * assembly settings and the hooks around the run.
 */
const PER_TEST_PROJECT = new Set(['.runsettings', 'allureConfig.json', 'MSTestSettings.cs', 'Support/TestRunHooks.cs']);

/**
 * The project folders a file of the test project templates (`rel`: its path under `{{tests}}`) goes to: always the test
 * project with `single`; with `multi` the web tests get the browser and end-to-end tests and their base test, the API
 * tests the API and protocol tests and the API base test, the main test project the other tests, every test project its own run
 * settings and hooks, and the framework library everything else.
 */
export function csRouteOf(layout: CsLayout, rel: string): string[] {
  if (!layout.multi) return [layout.testsDir];
  const tests = csTestProjects(layout);
  const dirOf = (role: CsProject['role']): string => (tests.find((p) => p.role === role) ?? tests[0]!).dir;
  if (PER_TEST_PROJECT.has(rel)) return tests.map((p) => p.dir);
  if (/^Tests\/(Web|E2e)\//.test(rel) || rel === 'Support/BaseTest.cs') return [dirOf('web')];
  if (/^Tests\/(Api|Protocols)\//.test(rel) || rel === 'Support/ApiBaseTest.cs') return [dirOf('api')];
  if (rel.startsWith('Tests/')) return [layout.testsDir];
  return [layout.frameworkDir];
}
