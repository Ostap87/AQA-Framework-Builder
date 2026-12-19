/**
 * The code checks of the quality step after Ruff and mypy (plan 9f, K2): one table for the CI files, the README and the
 * harness (`harness/python-combo.mjs`), so a generated project and the harness run the same commands.
 */

/** A check: the option that brings it, the CI step title, what the README says it does, and its arguments. */
export interface PyExtraCheck {
  id: string;
  title: string;
  does: string;
  /** The command, without the package manager's `run`; `codePaths` are the folders the scans cover. */
  args: (codePaths: readonly string[]) => string[];
}

export const PY_EXTRA_CHECKS: readonly PyExtraCheck[] = [
  { id: 'pyright', title: 'Type check with Pyright', does: 'checks the types with Pyright', args: () => ['pyright'] },
  {
    id: 'bandit',
    title: 'Scan the code with Bandit',
    does: 'scans the code for security issues',
    args: (codePaths) => ['bandit', '-c', 'pyproject.toml', '-r', ...codePaths, '-q'],
  },
  { id: 'vulture', title: 'Find dead code with Vulture', does: 'finds unused code', args: () => ['vulture'] },
  {
    id: 'deptry',
    title: 'Check the dependencies with deptry',
    does: 'checks that the imports and the declared dependencies match',
    args: () => ['deptry', '.'],
  },
];

/**
 * The folders (and files) of the framework and the tests that Bandit and Vulture scan: `src` and `tests` in a single
 * project; in a multi project the root `conftest.py` and the top-level folder of every module (`moduleDirs`, the paths of
 * the modules). Never `.`: the caches of the CI (`.uv-cache`...) and `.venv` would be scanned too. `demo_sut` stands in
 * for the system under test and stays out.
 */
export function pythonCodePaths(moduleDirs: readonly string[]): string[] {
  if (moduleDirs.length === 0) return ['src', 'tests'];
  return ['conftest.py', ...new Set(moduleDirs.map((dir) => dir.split('/')[0]!))];
}

/** The checks of the chosen options (`optionIds`), in table order. */
export function pythonExtraChecks(optionIds: Iterable<string>, codePaths: readonly string[]): { id: string; title: string; does: string; args: string[] }[] {
  const chosen = new Set(optionIds);
  return PY_EXTRA_CHECKS.filter(({ id }) => chosen.has(id)).map(({ id, title, does, args }) => ({ id, title, does, args: args(codePaths) }));
}
