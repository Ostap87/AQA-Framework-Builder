/**
 * The runner attributes of the generated test classes (plan 10a, 3.3 and R-C30): parallelism and retries are written
 * only here, so every template gets the same attributes.
 *
 * NUnit: `[Parallelizable(ParallelScope.Self)]` on every test class (the only scope Playwright supports; the tests of a
 * class run one after another, the classes in parallel). `retries: N` means N repeats, N + 1 attempts: NUnit counts
 * attempts, so `[Retry(N + 1)]`; NUnit retries only its own assertion failures, so `RetryExceptions` adds the
 * exceptions of a flaky browser or network (`PlaywrightException`, which `Expect(...)` throws too, and
 * `TimeoutException`). `retries` is 0 in 10a: no attribute.
 */

/** The exception types a NUnit `[Retry]` repeats besides assertion failures, in this order. */
export const NUNIT_RETRY_EXCEPTIONS = ['PlaywrightException', 'TimeoutException'] as const;

export interface CsRunnerAttrs {
  /** The class attribute of parallel test classes. */
  parallel: string;
  /** The method attribute of retries, or empty with `retries` 0. */
  retry: string;
  /** The number of repeats (`retries`). */
  retries: number;
}

export function nunitRetryAttribute(retries: number): string {
  if (!Number.isInteger(retries) || retries < 0) throw new Error(`retries must be a whole number >= 0, got ${retries}.`);
  if (retries === 0) return '';
  const types = NUNIT_RETRY_EXCEPTIONS.map((t) => `typeof(${t})`).join(', ');
  return `[Retry(${retries + 1}, RetryExceptions = new[] { ${types} })]`;
}

export function runnerAttrsOf(runner: string, retries = 0): CsRunnerAttrs {
  if (runner !== 'nunit') throw new Error(`No runner attributes for "${runner}".`);
  return { parallel: '[Parallelizable(ParallelScope.Self)]', retry: nunitRetryAttribute(retries), retries };
}
