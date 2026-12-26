/**
 * The runner attributes of the generated test classes (plan 10a/10b, 3.3 and R-C30): the test, smoke, parallelism and
 * retry attributes are written only here, so every template gets the same attributes for the chosen runner.
 *
 * `retries: N` (the `retries` option: 2) means N repeats, N + 1 attempts; every runner counts differently:
 * - NUnit: `[Test]`, `[Category("Smoke")]`, `[Parallelizable(ParallelScope.Self)]` on every test class (the only scope
 *   Playwright supports; the tests of a class run one after another, the classes in parallel). NUnit counts attempts,
 *   so `[Retry(N + 1)]`; it retries only its own assertion failures, so `RetryExceptions` adds the exceptions of a flaky
 *   browser or network: with Playwright `PlaywrightException` (which `Expect(...)` throws too) and `TimeoutException`,
 *   with Selenium `WebDriverException` (its timeouts derive from it) and `TimeoutException`, without either
 *   `TimeoutException` and `HttpRequestException`. The types are written with `global::`, so no using and
 *   no name of the project can hide them.
 * - xUnit v3: `[Fact]` / `[Theory]`, `[Trait("Category", "Smoke")]`; the classes run in parallel by default (test
 *   collections, `MaxParallelThreads` in .runsettings). Retries come from xRetry.v3, which counts attempts:
 *   `[RetryFact(N + 1)]` / `[RetryTheory(N + 1)]` instead of `[Fact]` / `[Theory]`; it repeats any failure.
 * - MSTest: `[TestClass]` on every test class, `[TestMethod]`, `[TestCategory("Smoke")]`; the classes run in parallel
 *   through `[assembly: Parallelize(Scope = ExecutionScope.ClassLevel)]` (`MSTestSettings.cs`). MSTest's `[Retry(N)]`
 *   counts repeats and repeats any failure.
 *
 * The cancellation token of the running test (R-C40) is written here too: NUnit's and xUnit's static test context, and
 * MSTest's `TestContext` property, which every MSTest class that passes the token declares (`contextProperty`).
 *
 * Plan 10h (R-C100): the tests that need Docker or a cloud account carry the category `Docker` or `Cloud` (NUnit
 * `[Category]`, xUnit `[Trait("Category", ...)]`, MSTest `[TestCategory]`); `Directory.Build.props` leaves both
 * categories out of a `dotnet test` without `--filter`, and `--filter Category=Docker` (MSTest: `TestCategory=Docker`)
 * runs them. A Docker test without Docker is skipped with the runner's own call: NUnit `Assert.Ignore`, xUnit v3
 * `Assert.Skip`, MSTest `Assert.Inconclusive`. The tests pass the token of the running test on (10h-fix R-C122): NUnit
 * `TestContext.CurrentContext.CancellationToken`, xUnit v3 `TestContext.Current.CancellationToken`, MSTest the
 * `TestContext.CancellationToken` of the `TestContext` property MSTest sets on the test class instance.
 */

/** The exception types a NUnit `[Retry]` repeats besides assertion failures, in this order. */
export const NUNIT_RETRY_EXCEPTIONS = {
  playwright: ['global::Microsoft.Playwright.PlaywrightException', 'global::System.TimeoutException'],
  selenium: ['global::OpenQA.Selenium.WebDriverException', 'global::System.TimeoutException'],
  other: ['global::System.TimeoutException', 'global::System.Net.Http.HttpRequestException'],
} as const;

/** The library whose flaky failures a NUnit retry repeats: Playwright, Selenium or neither. */
export type CsFlakyKind = keyof typeof NUNIT_RETRY_EXCEPTIONS;

/** The runners of the C# catalog (the options of the runner step). */
export const CS_RUNNERS = ['nunit', 'xunit-v3', 'mstest'] as const;
export type CsRunner = (typeof CS_RUNNERS)[number];

export interface CsRunnerAttrs {
  /** The class attribute of parallel test classes, or empty when the runner needs none (xUnit, MSTest). */
  parallel: string;
  /** The attribute every test class carries: NUnit the parallel one, MSTest `[TestClass]`, xUnit none (empty). */
  testClass: string;
  /** The attribute of a test method (with xUnit retries `[RetryFact(N + 1)]`). */
  test: string;
  /** The attribute of a data-driven test method (NUnit: none, the source attribute makes the test). */
  theory: string;
  /** The method attribute of retries, or empty with `retries` 0 or when `test` already retries (xUnit). */
  retry: string;
  /** The attribute of the smoke tests. */
  smoke: string;
  /** The `dotnet test --filter` expression of the smoke tests. */
  smokeFilter: string;
  /** The number of repeats (`retries`). */
  retries: number;
  /**
   * The member a test class declares to reach `cancellationToken`: MSTest's `TestContext` property (set by MSTest), empty with
   * NUnit and xUnit (static contexts). A class deriving from a base test that declares it (Selenium, Playwright) must not.
   */
  contextProperty: string;
  /** The test property of the categories in `dotnet test --filter`: `Category`, MSTest `TestCategory`. */
  category: string;
  /** The attribute of the tests that need Docker (category `Docker`). */
  docker: string;
  /** The attribute of the tests that need a cloud account (category `Cloud`). */
  cloud: string;
  /**
   * The attribute name of a name-value property of a test (plan 10e): `Property`, `Trait` or `TestProperty`. The JUnit logger
   * writes it as a property of the test case, which Xray (test_key) and trcli (test_id) read.
   */
  property: string;
  /**
   * A test attribute up to the name it gives the test, e.g. `TestCase(TestName = `: the template adds `"name")`. Empty with
   * xUnit v3, where the JUnit logger writes the method name and not the DisplayName, so the method carries the name.
   */
  namedTest: string;
  /** The call that skips the running test with a reason (`Assert.Ignore`, `Assert.Skip`, `Assert.Inconclusive`). */
  skip: string;
  /**
   * The cancellation token of the running test: cancelled when the run is cancelled or the test times out. MSTest reads it
   * from the instance property `TestContext`, so its test classes declare that property and read the token in instance
   * members only.
   */
  cancellationToken: string;
}

function checkRetries(retries: number): void {
  if (!Number.isInteger(retries) || retries < 0) throw new Error(`retries must be a whole number >= 0, got ${retries}.`);
}

export function nunitRetryAttribute(retries: number, flaky: CsFlakyKind): string {
  checkRetries(retries);
  if (retries === 0) return '';
  const types = NUNIT_RETRY_EXCEPTIONS[flaky].map((t) => `typeof(${t})`).join(', ');
  return `[Retry(${retries + 1}, RetryExceptions = new[] { ${types} })]`;
}

export function isCsRunner(runner: string): runner is CsRunner {
  return (CS_RUNNERS as readonly string[]).includes(runner);
}

export function runnerAttrsOf(runner: string, retries: number, flaky: CsFlakyKind): CsRunnerAttrs {
  checkRetries(retries);
  switch (runner) {
    case 'nunit': {
      const parallel = '[Parallelizable(ParallelScope.Self)]';
      return {
        parallel,
        testClass: parallel,
        test: '[Test]',
        theory: '',
        retry: nunitRetryAttribute(retries, flaky),
        smoke: '[Category("Smoke")]',
        smokeFilter: 'Category=Smoke',
        retries,
        contextProperty: '',
        category: 'Category',
        docker: '[Category("Docker")]',
        cloud: '[Category("Cloud")]',
        property: 'Property',
        namedTest: 'TestCase(TestName = ',
        skip: 'Assert.Ignore',
        cancellationToken: 'TestContext.CurrentContext.CancellationToken',
      };
    }
    case 'xunit-v3':
      return {
        parallel: '',
        testClass: '',
        test: retries === 0 ? '[Fact]' : `[RetryFact(${retries + 1})]`,
        theory: retries === 0 ? '[Theory]' : `[RetryTheory(${retries + 1})]`,
        retry: '',
        smoke: '[Trait("Category", "Smoke")]',
        smokeFilter: 'Category=Smoke',
        retries,
        contextProperty: '',
        category: 'Category',
        docker: '[Trait("Category", "Docker")]',
        cloud: '[Trait("Category", "Cloud")]',
        property: 'Trait',
        namedTest: '',
        skip: 'Assert.Skip',
        cancellationToken: 'TestContext.Current.CancellationToken',
      };
    case 'mstest':
      return {
        parallel: '',
        testClass: '[TestClass]',
        test: '[TestMethod]',
        theory: '[TestMethod]',
        retry: retries === 0 ? '' : `[Retry(${retries})]`,
        smoke: '[TestCategory("Smoke")]',
        smokeFilter: 'TestCategory=Smoke',
        retries,
        contextProperty: 'public TestContext TestContext { get; set; } = null!;',
        category: 'TestCategory',
        docker: '[TestCategory("Docker")]',
        cloud: '[TestCategory("Cloud")]',
        property: 'TestProperty',
        namedTest: 'TestMethod(DisplayName = ',
        skip: 'Assert.Inconclusive',
        cancellationToken: 'TestContext.CancellationToken',
      };
    default:
      throw new Error(`No runner attributes for "${runner}".`);
  }
}