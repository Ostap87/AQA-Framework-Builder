/** The solutions of the exercises in a generated TUTORIAL.md: `// File: <path>` or `# File: <path>` blocks. */
export function tutorialSolutions(tutorial: string): { path: string; body: string }[];

/** The solution files that add a test to the smoke run (test classes and feature files). */
export function addedTests(solutions: { path: string }[]): number;

/** The tutorial's "run only this test class" command (`./mvnw ... -Dtest=` or `./gradlew ... --tests`), if any. */
export function singleTestCommand(tutorial: string): { tool: 'mvnw' | 'gradlew'; args: string[] } | undefined;
