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
  'A', 'Acks', 'Action', 'Activator', 'Active', 'Allure', 'AllureApi', 'AllureNUnit', 'ApiBaseTest', 'ApiServices',
  'AppContext', 'ArgumentNullException', 'AriaRole', 'Array', 'Assert', 'AssertionException', 'Attribute',
  'AutoOffsetReset', 'AutomaticRecoveryEnabled', 'Avro', 'AvroCodec', 'AvroException', 'AwesomeAssertions',
  'BackoffType', 'BasePage', 'BaseTest', 'BasicProperties', 'BinaryDecoder', 'BinaryEncoder', 'BirthDate', 'Body',
  'Bogus', 'Boolean', 'BrowserNewContextOptions', 'Byte', 'CamelCasePropertyNamesContractResolver', 'CancellationToken',
  'CancellationTokenSource', 'Category', 'Char', 'ClientProvidedName', 'ClientWebSocket', 'ConfigurationBuilder',
  'Configure', 'Confluent', 'ConnectionFactory', 'Console', 'ConsumerBuilder', 'ConsumerConfig', 'Contains',
  'ContentType', 'Context', 'Convert', 'CultureInfo', 'DashManifest', 'DashRepresentation', 'DateTime',
  'DateTimeOffset', 'Decimal', 'Delay', 'DelayBackoffType', 'DeliveryMode', 'DeliveryModes', 'DemoServer',
  'Description', 'Dictionary', 'Directory', 'Does', 'DotNetEnv', 'Double', 'Email', 'EnableAutoCommit',
  'EnableIdempotence', 'Encoding', 'Ended', 'Enumerable', 'Env', 'Envelope', 'Environment', 'Eventually', 'Exception',
  'Explicit', 'Factory', 'Faker', 'FastPoll', 'FhirClient', 'FhirClientSettings', 'FhirJson', 'FhirOperationException',
  'File', 'FileInfo', 'FlakyHandler', 'FluentActions', 'FormatException', 'FullPage', 'Func', 'GenericDatumReader',
  'GenericDatumWriter', 'GenericRecord', 'Get', 'GetUserRequest', 'Given', 'Google', 'GraphQlClient', 'GraphQlResponse',
  'GroupId', 'Grpc', 'GrpcChannel', 'GrpcStubServer', 'Guid', 'Has', 'HashSet', 'Height', 'Hl7', 'HlsPlaylist',
  'HlsSegment', 'HlsVariant', 'HomePage', 'Http', 'HttpClient', 'HttpListener', 'HttpListenerContext',
  'HttpListenerException', 'HttpListenerResponse', 'HttpMessageHandler', 'HttpMethod', 'HttpProtocols',
  'HttpRequestException', 'HttpRequestMessage', 'HttpResponseMessage', 'HttpRetryStrategyOptions',
  'HttpStandardResilienceOptions', 'HttpStatusCode', 'HttpUsersClient', 'HumanName', 'IAPIRequestContext',
  'IAPIResponse', 'IApiResponse', 'IAsyncDisposable',
  'IConsumerContext', 'IDeserializer', 'IDisposable', 'IEnumerable', 'IHttpClientFactory', 'ILocator', 'ILogger',
  'IPAddress', 'IPactBuilderV4', 'IPage', 'IReadOnlyList', 'ISerializer', 'IUsersApi', 'IWebSocketRoute', 'Ignore',
  'Inf', 'Instance', 'Int32', 'Int64', 'Interlocked', 'InvalidDataException', 'InvalidOperationException', 'Is',
  'JToken', 'JsonArray', 'JsonConvert', 'JsonException', 'JsonFormatter', 'JsonMessageSerializer', 'JsonNet',
  'JsonNode', 'JsonNodeOptions', 'JsonObject', 'JsonOptions', 'JsonParser', 'JsonSchema', 'JsonSerializable',
  'JsonSerializationException', 'JsonSerializer', 'JsonSerializerContext', 'JsonSerializerDefaults',
  'JsonSerializerOptions', 'JsonSerializerSettings', 'JsonSourceGenerationOptions', 'KafkaSettings', 'Lazy', 'Lines',
  'List', 'Locale', 'Log', 'LogLevel', 'LoggerConfiguration', 'LoggerMessage', 'Logging', 'LoginForm', 'LoginLink',
  'LoginPage', 'LoginSteps', 'Master', 'Match', 'Math', 'MaxRetryAttempts', 'Media', 'MediaTypeWithQualityHeaderValue',
  'MemoryStream', 'Message', 'MessageComponentType', 'MessageTimeoutMs', 'Microsoft', 'ModelInfo', 'Mpd', 'NJsonSchema',
  'NUnit', 'Name', 'NewProperties', 'Newtonsoft', 'NonParallelizable', 'NotFound', 'Null', 'NullValueHandling',
  'Nullable', 'Object', 'OneTimeSetUp', 'OneTimeTearDown', 'Options', 'Order', 'OrderLine', 'OtherRoles', 'Pact',
  'PactConfig', 'PactNet', 'PactVerifier', 'PactVerifierConfig', 'Page', 'PageTest', 'Pages', 'Parallelizable',
  'Password', 'Path', 'Patient', 'Patient1', 'Playwright', 'PlaywrightException', 'PlaywrightTest',
  'PlaywrightUsersClient', 'Polly', 'Post', 'PredicateBuilder', 'Prefix', 'ProducerBuilder', 'ProducerConfig',
  'Provider', 'Quantity', 'RabbitMQ', 'RabbitMqSettings', 'Random', 'ReadOnlySpan', 'RecordSchema', 'Refit', 'Regex',
  'Reordered', 'Request', 'RequestedConnectionTimeout', 'ResilienceHandler', 'ResiliencePipelineBuilder', 'Resource',
  'ResourceFormat', 'Response', 'RestClient', 'RestClientFactory', 'RestClientOptions', 'RestRequest', 'RestResponse',
  'RestSharp', 'Retry', 'RetryStrategyOptions', 'RollingInterval', 'RpcException', 'SHA256', 'SaveOptions', 'Schema',
  'SchemaValidator', 'Schemas', 'Screenshots', 'SerializationContext', 'Serilog', 'SerilogLoggerFactory',
  'ServerCallContext', 'ServiceCollection', 'ServiceProvider', 'SetUp', 'SetUpFixture', 'Settings', 'SharedClient',
  'Snapshots', 'SoapClient', 'SoapFaultException', 'Sources', 'Status', 'StatusCode', 'Stream', 'StreamInf',
  'StreamReader', 'StreamWriter', 'String', 'StringComparer', 'StringComparison', 'StringContent', 'StubHttpServer',
  'StubUserService', 'Submit', 'System', 'T', 'TService', 'TargetDurationTag', 'Task', 'TcpListener', 'TearDown',
  'Test', 'TestCase', 'TestCaseData', 'TestCaseSource', 'TestContext', 'TestDataLoader', 'TestFixture', 'TestRun',
  'TestSettings', 'TestStatus', 'TextWebSocket', 'Thread', 'Throws', 'TimeSpan', 'Timeout', 'TimeoutException',
  'TimeoutRejectedException', 'Type', 'TypeNameHandling', 'UnsafeFileNameChars', 'Uri', 'UriBuilder', 'UriKind', 'Url',
  'User', 'UserBuilder', 'UserEvent', 'UserReply', 'UserSchema', 'UserService', 'Username', 'UsersClient',
  'UsersContract', 'UsersFromJson', 'UsersJsonContext', 'ValidationError', 'ValidationErrorKind', 'Value',
  'ValueContext', 'ValueTask', 'ValueWebSocketReceiveResult', 'Values', 'Version', 'ViewportSize', 'WebApplication',
  'WebSocketCloseStatus', 'WebSocketError', 'WebSocketException', 'WebSocketMessageType', 'WebSocketState', 'WireMock',
  'WireMockServer', 'XAttribute', 'XDocument', 'XElement', 'XNamespace', 'XmlConvert',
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
