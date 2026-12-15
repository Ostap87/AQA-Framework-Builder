import type { ResolvedOption, ResolvedProject, TestRunner } from '@fb/engine';

/**
 * The test runner of a TypeScript project (plan 7g): the `testRunner` of the one resolved variant that has it (the
 * option of the `runner` step). Throws when none or several do.
 */
export function testRunnerOf(resolved: ResolvedProject): TestRunner {
  return testRunnerOptionOf(resolved).variant.testRunner!;
}

/** The resolved option that owns the project's `testRunner` (its name and version name the runner in README and CI). */
export function testRunnerOptionOf(resolved: ResolvedProject): ResolvedOption {
  const owners = resolved.options.filter(({ variant }) => variant.testRunner !== undefined);
  if (owners.length !== 1) {
    throw new Error(
      `A TypeScript project needs exactly one option with a testRunner; found ${owners.length}${owners.length > 0 ? ` (${owners.map(({ option }) => option.id).join(', ')})` : ''}.`,
    );
  }
  return owners[0]!;
}
