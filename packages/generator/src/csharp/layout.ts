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
 *   with web tests) and `tests/<Name>.Api.Tests/` (API tests, with an API client), `tests/<Name>.Mobile.Tests/` (the
 *   mobile tests, with the mobile step; plan 10g), or one `tests/<Name>.Tests/` without any of them. With Reqnroll the
 *   features, step definitions and hooks are one `tests/<Name>.Tests/` (plan 10g). Each test project references the
 *   framework. The templates still write every file under `{{tests}}`; {@link csRouteOf} moves it to its project.
 */
import type { ResolvedProject } from '@fb/engine';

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
  'Action', 'Activator', 'AfterScenario', 'AfterTestRun', 'Allure', 'AllureApi', 'AllureNUnit', 'AndroidDriver',
  'ApiBaseTest', 'ApiSession', 'AppContext', 'AppiumDriver', 'AppiumOptions', 'AppiumUrl', 'ArgumentException',
  'ArgumentNullException', 'AriaRole', 'Array', 'AssemblyCleanup', 'AssemblyFixture', 'AssemblyInitialize', 'Assert',
  'Atata', 'AtataContext', 'AtataContextScope', 'Attribute', 'AutomationName', 'AwesomeAssertions', 'BasePage',
  'BaseScreen', 'BaseTest', 'BeforeScenario', 'BeforeTestRun', 'Binding', 'Bogus', 'Boolean', 'Browser',
  'BrowserHooks', 'BrowserNewContextOptions', 'BrowserSession', 'Button', 'By', 'Byte', 'CancellationToken',
  'CancellationTokenSource', 'Capability', 'Category', 'Channel', 'Char', 'ChromeDriver', 'ChromeOptions',
  'ChromiumOptions', 'ClassCleanup', 'ClassInitialize', 'CloudAccessKey', 'CloudUser', 'CollectionAssert',
  'CommandTimeout', 'ConfigurationBuilder', 'Console', 'Contains', 'Context', 'Convert', 'Credentials', 'CultureInfo',
  'DataRow', 'DateTime', 'DateTimeOffset', 'Decimal', 'DefaultWait', 'DemoServer', 'Dependencies', 'Description',
  'Dictionary', 'Directory', 'DispatchProxy', 'Does', 'DotNetEnv', 'Double', 'Driver', 'DriverFactory', 'DynamicData',
  'EdgeDriver', 'EdgeOptions', 'Email', 'Encoding', 'Enumerable', 'Env', 'Environment', 'ErrorOf', 'Exception',
  'ExecutionScope', 'ExpectedConditions', 'Explicit', 'Fact', 'Factory', 'FakeDevice', 'FakeElement', 'Faker',
  'FeatureContext', 'File', 'FindById', 'FindFirst', 'FirefoxDriver', 'FirefoxOptions', 'FullPage', 'Func', 'Gate',
  'GC', 'GeneratedRegex', 'Given', 'Guid', 'H1', 'Has', 'HashSet', 'Height', 'HomePage', 'HttpClient', 'HttpListener',
  'HttpListenerContext', 'HttpListenerException', 'HttpListenerResponse', 'HttpRequestException', 'HttpStatusCode',
  'IAPIRequestContext', 'IAPIResponse', 'IAsyncLifetime', 'IBrowser', 'IBrowserContext', 'ICapabilities',
  'IDictionary', 'IDisposable', 'IEnumerable', 'Ignore', 'IJavaScriptExecutor', 'ILocator', 'ILogger', 'InlineData',
  'Instance', 'Int32', 'Int64', 'Interlocked', 'InvalidDataException', 'InvalidOperationException', 'IOException',
  'IOSDriver', 'IPAddress', 'IPage', 'IPlaywright', 'IReadOnlyList', 'IReqnrollOutputHelper', 'Is', 'ISearchContext',
  'IServiceCollection', 'ITakesScreenshot', 'ITestOutputHelper', 'IWebDriver', 'IWebElement', 'JsonException',
  'JsonNode', 'JsonNodeOptions', 'JsonObject', 'JsonOptions', 'JsonSerializer', 'JsonSerializerDefaults',
  'JsonSerializerOptions', 'Justification', 'KeepEvidence', 'Lazy', 'Link', 'List', 'Locale', 'Log',
  'LoggerConfiguration', 'LoggerMessage', 'Logging', 'Login', 'LoginForm', 'LoginLink', 'LoginPage', 'LoginScreen',
  'LoginSteps', 'LogLevel', 'Math', 'MaxReasonLength', 'MemberData', 'Message', 'MethodInfo', 'Microsoft', 'MobileBy',
  'MobileCapabilities', 'MobileCloudStatus', 'MobileConfig', 'MobileDriverFactory', 'NonParallelizable',
  'NoSuchElementException', 'NotSupportedException', 'Nullable', 'NUnit', 'Object', 'Ok', 'OneTimeSetUp',
  'OneTimeTearDown', 'OpenQA', 'Order', 'Page', 'Pages', 'PageTest', 'Parallelizable', 'Parallelize', 'ParallelScope',
  'Password', 'PasswordInput', 'Path', 'Playwright', 'PlaywrightException', 'PlaywrightHost', 'PlaywrightTest',
  'PlaywrightUsersClient', 'Prefix', 'Random', 'Regex', 'Reqnroll', 'Request', 'RestClient', 'RestClientFactory',
  'RestClientOptions', 'RestRequest', 'RestResponse', 'RestSharp', 'Retry', 'RetryFact', 'RetryTheory',
  'RollingInterval', 'ScenarioContext', 'ScenarioDependencies', 'Scope', 'Screenshot', 'ScreenshotImageFormat',
  'Screenshots', 'Selenium', 'SemaphoreSlim', 'Serilog', 'SerilogLoggerFactory', 'ServiceCollection', 'Session',
  'SetUp', 'SetUpFixture', 'SHA256', 'SharedClient', 'Snapshots', 'Sources', 'Stream', 'StreamReader', 'StreamWriter',
  'String', 'StringBuilder', 'StringComparer', 'StringComparison', 'Submit', 'SubmitButton', 'SuppressMessage',
  'System', 'T', 'Task', 'TcpListener', 'TearDown', 'Test', 'TestCase', 'TestCaseData', 'TestCaseSource',
  'TestCategory', 'TestClass', 'TestCleanup', 'TestContext', 'TestDataLoader', 'TestFixture', 'TestInitialize',
  'TestMethod', 'TestName', 'TestOutcome', 'TestResult', 'TestRun', 'TestRunHooks', 'TestSettings', 'TestState',
  'TestStatus', 'TException', 'Text', 'TextInput', 'Then', 'Theory', 'TheoryData', 'Thread', 'Throws', 'Timeout',
  'TimeoutException', 'TimeSpan', 'Trait', 'Type', 'UnitTestOutcome', 'UnsafeFileNameChars', 'Uri', 'UriComponents',
  'UriFormat', 'UriKind', 'Url', 'User', 'UserBuilder', 'Username', 'UsersClient', 'UsersFromJson', 'Values',
  'ValueTask', 'Variable', 'VendorBlock', 'Version', 'ViewportSize', 'Wait', 'WebDriver', 'WebDriverException',
  'WebDriverSession', 'WebDriverWait', 'When', 'Workers', 'Xunit',
  // Plan 10g, fix round 2: the guarded Appium transport and its fake-hub tests.
  'CloudHubs', 'Collector', 'Command', 'ConcurrentQueue', 'DelegatingHandler', 'FakeHub', 'HttpCommandExecutor',
  'HttpMessageHandler', 'HttpRequestMessage', 'HttpResponseMessage', 'ILogContext', 'ILogHandler', 'LogEvent',
  'LogEventLevel', 'Messages', 'MobileCommandExecutor', 'MobileSetupSmokeTests', 'NetworkStream', 'NoRedirects',
  'Requests', 'Response', 'SeleniumLogCapture', 'SocketException', 'SocketsHttpHandler', 'Success', 'TcpClient',
  'UseCookies',
  // Plan 10g, fix round 3: names in `or` patterns, `foreach` declarations and casts.
  'DictionaryEntry', 'DriverCommand', 'Encoded', 'Executor', 'IPEndPoint', 'JsonEncodedText', 'ObjectDisposedException',
  'OperationCanceledException', 'UnauthorizedAccessException', 'WebProxy',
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
  // Reqnroll keeps every feature and its step definitions in one test project (the bindings of one assembly).
  const reqnroll = resolved.options.some(({ option }) => option.id === 'reqnroll');
  const projects: CsProject[] = [];
  if (multi) {
    projects.push(project('framework', `${name}.Framework`, 'src'));
    if (!reqnroll) {
      if (stepChosen(resolved, 'web')) projects.push(project('web', `${name}.Web.Tests`, 'tests'));
      if (stepChosen(resolved, 'api')) projects.push(project('api', `${name}.Api.Tests`, 'tests'));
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
 * The files every test project gets its own copy of with `multi`: the run settings, the Allure settings, the MSTest
 * assembly settings and the hooks around the run.
 */
const PER_TEST_PROJECT = new Set(['.runsettings', 'allureConfig.json', 'MSTestSettings.cs', 'Support/TestRunHooks.cs']);

/**
 * The project folders a file of the test project templates (`rel`: its path under `{{tests}}`) goes to: always the test
 * project with `single`; with `multi` the web tests get the browser and end-to-end tests and their base test, the API
 * tests the API tests and their base test, the mobile tests the mobile tests, the main test project the other tests and
 * the Reqnroll features, bindings and settings, every test project its own run settings and hooks, and the framework
 * library everything else.
 */
export function csRouteOf(layout: CsLayout, rel: string): string[] {
  if (!layout.multi) return [layout.testsDir];
  const tests = csTestProjects(layout);
  const dirOf = (role: CsProject['role']): string => (tests.find((p) => p.role === role) ?? tests[0]!).dir;
  if (PER_TEST_PROJECT.has(rel)) return tests.map((p) => p.dir);
  if (/^Tests\/(Web|E2e)\//.test(rel) || rel === 'Support/BaseTest.cs') return [dirOf('web')];
  if (rel.startsWith('Tests/Api/') || rel === 'Support/ApiBaseTest.cs') return [dirOf('api')];
  if (rel.startsWith('Tests/Mobile/')) return [dirOf('mobile')];
  if (rel.startsWith('Tests/') || REQNROLL_TESTS.test(rel)) return [layout.testsDir];
  return [layout.frameworkDir];
}

/** The files of Reqnroll that belong to its test project: the features, their bindings and its configuration. */
const REQNROLL_TESTS = /^(Features|StepDefinitions|Hooks)\/|^reqnroll\.json$/;

/**
 * The files of the test project templates that Reqnroll replaces (plan 10g): the test classes (its features and step
 * definitions instead), their base classes and the hooks around the run (its `[BeforeTestRun]` hooks instead).
 */
export const csReqnrollReplaces = (rel: string): boolean =>
  rel.startsWith('Tests/') || ['Support/BaseTest.cs', 'Support/ApiBaseTest.cs', 'Support/TestRunHooks.cs'].includes(rel);
