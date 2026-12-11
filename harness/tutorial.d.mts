/** The solutions of the exercises in a generated TUTORIAL.md: `// File: <path>` or `# File: <path>` blocks. */
export function tutorialSolutions(tutorial: string): { path: string; body: string }[];

/** The solution files that add a test to the smoke run (test classes and feature files). */
export function addedTests(solutions: { path: string }[]): number;

/** The Maven arguments of the tutorial's "run only this test class" command, if any. */
export function singleTestCommand(tutorial: string): string[] | undefined;
