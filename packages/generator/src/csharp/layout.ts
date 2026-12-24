/**
 * Where the files of a C# project go (plan 10a `single`, plan 10b `multi`).
 *
 * The C# name of the project is the PascalCase of its artifact id (`cs-defaults-single` → `CsDefaultsSingle`): the
 * solution file, the projects and the root namespace use it. Every project's `RootNamespace` is `<Name>`, so the
 * namespace of every class follows its folder (`<Name>.Pages`, `<Name>.Tests.Web`) whichever project holds it.
 *
 * - `single`: one test project `tests/<Name>.Tests/` holds everything.
 * - `multi`: the framework code (settings, pages, steps, API clients, data, the demo application, logging) is the class
 *   library `src/<Name>.Framework/`; the tests are split into `tests/<Name>.Web.Tests/` (browser and end-to-end tests,
 *   with web tests) and `tests/<Name>.Api.Tests/` (API tests, with an API client), or one `tests/<Name>.Tests/` without
 *   either. Each test project references the framework. The templates still write every file under `{{tests}}`;
 *   {@link csRouteOf} moves it to its project.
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
  'AccessToken', 'AccessTokenResponse', 'Action', 'Activator', 'AllowHttp', 'Allure', 'AllureApi', 'AllureNUnit',
  'Amazon', 'AmazonSecretsManagerClient', 'AmazonSecretsManagerConfig', 'AmazonServiceException', 'ApiBaseTest',
  'AppContext', 'ArgumentException', 'ArgumentNullException', 'AriaRole', 'Array', 'AssemblyCleanup',
  'AssemblyFixture', 'AssemblyInitialize', 'Assert', 'Assertions', 'Attribute', 'Audience', 'Auth0',
  'Auth0TokenClient', 'AuthenticationApiClient', 'AuthenticationFailedException', 'AuthenticationHeaderValue',
  'AuthException', 'AuthProviders', 'AuthSettings', 'AwesomeAssertions', 'AWSCredentials', 'AwsSecretsSettings',
  'AwsSecretStore', 'Azure', 'AzureKeyVaultSecretStore', 'BasePage', 'BaseTest', 'BasicAWSCredentials',
  'BearerTokenHandler', 'Bogus', 'Boolean', 'Browser', 'BrowserNewContextOptions', 'BrowserStack', 'BrowserType',
  'BrowserTypeConnectOptions', 'By', 'Byte', 'CancellationToken', 'CancellationTokenSource', 'Category', 'Char',
  'Check', 'Checked', 'ChromeDriver', 'ChromeOptions', 'ChromiumOptions', 'CiVariables', 'ClassCleanup',
  'ClassInitialize', 'Client',
  'ClientCredentialsTokenRequest', 'ClientId', 'ClientSecret', 'CloudBrowser', 'Clouds',
  'ConfidentialClientApplicationBuilder', 'ConfigurationBuilder', 'Console', 'ContainerBuilder', 'Contains', 'Context',
  'Convert', 'CreateContainerParameters', 'CreateSecretRequest', 'Ct', 'CultureInfo', 'DataRow', 'DateTime',
  'DateTimeOffset', 'Decimal', 'Default', 'DefaultAzureCredential', 'DefaultWait', 'DelegatingHandler', 'DemoServer',
  'Description', 'DevServer', 'Dictionary', 'Directory', 'DirectoryPath', 'DiscoveryDocumentRequest',
  'DiscoveryDocumentResponse',
  'Docker', 'DockerRuntime', 'DockerUnavailableException', 'Does', 'DotNet', 'DotNetEnv', 'Double', 'Driver',
  'DriverFactory', 'DriverOptions', 'Duende', 'DynamicData', 'EdgeDriver', 'EdgeOptions', 'Email', 'Encoding',
  'Endpoints', 'EntraTokenClient', 'Enumerable', 'Env', 'Environment', 'EnvironmentVariables', 'ErrorApiException',
  'Exception', 'ExecutionScope', 'ExpectedConditions', 'Explicit', 'Fact', 'Factory', 'Fake', 'FakeCredential',
  'Faker', 'File', 'FilePath', 'FirefoxDriver', 'FirefoxOptions', 'FixedHttpClientFactory', 'FixedTokens', 'FullPage',
  'Func', 'GC', 'GeneratedRegex', 'GetSecretValueRequest', 'GetSecretValueResponse', 'Guid', 'Has', 'HashSet',
  'Height', 'HomePage', 'HttpClient', 'HttpClientAuthenticationConnection', 'HttpClientFactory', 'HttpClientHandler',
  'HttpClientTransport', 'HttpCommandExecutor', 'HttpListener', 'HttpListenerContext', 'HttpListenerException',
  'HttpListenerResponse', 'HttpMessageHandler', 'HttpMethod', 'HttpRequestException', 'HttpRequestMessage',
  'HttpResponseMessage', 'HttpStatusCode', 'IAmazonSecretsManager', 'IAPIRequestContext', 'IAPIResponse',
  'IAsyncLifetime', 'IBrowser', 'IBrowserType', 'IClientConfig', 'IConfidentialClientApplication', 'IDictionary',
  'IDisposable', 'IEnumerable',
  'Ignore', 'IJavaScriptExecutor', 'ILocator', 'ILogger', 'IMsalHttpClientFactory', 'InlineData', 'Instance', 'Int32',
  'Int64', 'Interlocked', 'InvalidDataException', 'InvalidOperationException', 'IPAddress', 'IPage',
  'IReadOnlyDictionary', 'IReadOnlyList', 'Is', 'ISecretStore', 'Issuer', 'IssuerOf', 'ITakesScreenshot',
  'ITestOutputHelper', 'ITokenClient', 'IVaultClient', 'IWebDriver', 'IWebElement', 'JsonContent', 'JsonDocument',
  'JsonElement', 'JsonEncodedText', 'JsonException', 'JsonNode', 'JsonNodeOptions', 'JsonObject', 'JsonOptions',
  'JsonSerializer',
  'JsonSerializerDefaults', 'JsonSerializerOptions', 'JsonValueKind', 'Justification', 'KeycloakBuilder',
  'KeyVaultSecret', 'Lazy', 'List', 'Locale', 'LocalHosts', 'Log', 'LoggerConfiguration', 'LoggerMessage', 'Logging',
  'LoginForm',
  'LoginLink', 'LoginPage', 'LoginSteps', 'LogLevel', 'Longest', 'ManualClock', 'Math', 'MaxErrorRetry', 'MemberData',
  'Message', 'Microsoft', 'Mount', 'MsalClientException', 'MsalServiceException', 'MyHttpClientProviderFunc',
  'Namespace', 'NonParallelizable', 'NoSuchElementException', 'Nullable', 'NUnit', 'Object', 'OidcTokenClient', 'OK',
  'OneTimeSetUp', 'OneTimeTearDown', 'OpenBao', 'OpenQA', 'Order', 'Page', 'Pages', 'PageTest', 'Parallelizable',
  'Parallelize',
  'Parameters', 'Password', 'PasswordTokenRequest', 'Path', 'Playwright', 'PlaywrightException', 'PlaywrightServer',
  'PlaywrightTest', 'PlaywrightUsersClient', 'Policy', 'Post', 'PostProcessHttpClientHandlerAction', 'Prefix',
  'Presets', 'ProviderPreset', 'Random', 'RandomNumberGenerator', 'Read', 'Regex', 'RegexOptions', 'RegionEndpoint',
  'Regions',
  'RemoteWebDriver', 'Request', 'RequestFailedException', 'Requests', 'ResourceOwnerTokenRequest', 'ResponseErrorType',
  'RestClient', 'RestClientFactory', 'RestClientOptions', 'RestRequest', 'RestResponse', 'RestSharp', 'Retry',
  'RetryFact', 'RetryTheory', 'RollingInterval', 'SauceLabs', 'Scope', 'Screenshot', 'ScreenshotImageFormat',
  'Screenshots', 'Secret', 'SecretClient', 'SecretClientOptions', 'SecretException', 'SecretString', 'SecretValues',
  'Selenium', 'SeleniumGrid', 'SemaphoreSlim', 'Serilog', 'SerilogLoggerFactory', 'SetUp', 'SetUpFixture', 'SHA256',
  'SharedClient', 'ShortNames', 'Snapshots', 'SocketsHttpHandler', 'Sources', 'SteppingTime', 'Stream', 'StreamReader',
  'StreamWriter', 'String', 'StringComparer', 'StringComparison', 'StringContent', 'StringSplitOptions',
  'StubHttpHandler', 'Submit', 'SubmitButton', 'SuppressMessage', 'System', 'T', 'Task', 'TcpListener', 'TearDown',
  'Test', 'TestCase', 'TestCaseData', 'TestCaseSource', 'TestCategory', 'TestClass', 'TestCleanup', 'Testcontainers',
  'TestcontainersSettings',
  'TestContext', 'TestDataLoader', 'TestFixture', 'TestInitialize', 'TestMethod', 'TestMuAi', 'TestOutcome',
  'TestResult', 'TestRun', 'TestRunHooks', 'TestSettings', 'TestState', 'TestStatus', 'TException', 'Theory',
  'TheoryData', 'Thread', 'Throws', 'Timeout', 'TimeoutException', 'TimeProvider', 'TimeSpan', 'Token',
  'TokenAuthMethodInfo', 'TokenCache', 'TokenCredential', 'TokenRequestContext', 'TokenUrl', 'Trait', 'Type',
  'UnitTestOutcome', 'Unknown', 'UnreachableException', 'UnsafeFileNameChars', 'Uri', 'UriBuilder', 'UriComponents',
  'UriFormat', 'UriKind', 'UriSchemeWss', 'User', 'UserBuilder', 'UserName', 'Username', 'UsersClient',
  'UsersFromJson', 'Values', 'ValueTask', 'VaultApiException', 'VaultClient', 'VaultClientSettings',
  'VaultSecretStore', 'VaultServiceTimeout', 'VaultSettings', 'VaultSharp', 'Version', 'ViewportSize', 'Wait',
  'WebDriver', 'WebDriverException', 'WebDriverWait', 'WebUtility', 'Workers', 'Xunit',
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

export function csLayoutOf(resolved: ResolvedProject): CsLayout {
  const name = csNameOf(resolved.project.artifactId);
  const multi = resolved.structure === 'multi';
  const projects: CsProject[] = [];
  if (multi) {
    projects.push(project('framework', `${name}.Framework`, 'src'));
    if (stepChosen(resolved, 'web')) projects.push(project('web', `${name}.Web.Tests`, 'tests'));
    if (stepChosen(resolved, 'api')) projects.push(project('api', `${name}.Api.Tests`, 'tests'));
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
 * tests the API tests and their base test, the main test project the other tests, every test project its own run
 * settings and hooks, and the framework library everything else.
 */
export function csRouteOf(layout: CsLayout, rel: string): string[] {
  if (!layout.multi) return [layout.testsDir];
  const tests = csTestProjects(layout);
  const dirOf = (role: CsProject['role']): string => (tests.find((p) => p.role === role) ?? tests[0]!).dir;
  if (PER_TEST_PROJECT.has(rel)) return tests.map((p) => p.dir);
  if (/^Tests\/(Web|E2e)\//.test(rel) || rel === 'Support/BaseTest.cs') return [dirOf('web')];
  if (rel.startsWith('Tests/Api/') || rel === 'Support/ApiBaseTest.cs') return [dirOf('api')];
  if (rel.startsWith('Tests/')) return [layout.testsDir];
  return [layout.frameworkDir];
}
