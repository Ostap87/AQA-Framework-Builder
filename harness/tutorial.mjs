// Reads the exercises of a generated TUTORIAL.md (plan 5d, learning mode) for the harness check `expect.tutorial`.

/**
 * The solutions of the exercises: fenced blocks whose first line is `// File: <path>` (Java) or `# File: <path>`
 * (Gherkin). `body` is the whole block, the `File:` comment included, as a learner would paste it.
 */
export function tutorialSolutions(tutorial) {
  return [...tutorial.matchAll(/```\w*\n((?:\/\/|#) File: (\S+)\n[\s\S]*?)```/g)].map((m) => ({ path: m[2], body: m[1] }));
}

/** The solution files that add a test to the smoke run: test classes and feature files (one `@smoke` scenario each). */
export function addedTests(solutions) {
  return solutions.filter(({ path }) => /Test\.java$|\.feature$/.test(path)).length;
}

/**
 * The tutorial's "run only this test class" command (the `./mvnw` line of a bash block that names `-Dtest=`, or the
 * `./gradlew` line that names `--tests`): `{ tool, args }`, or undefined when there is none.
 */
export function singleTestCommand(tutorial) {
  for (const [, body] of tutorial.matchAll(/```bash\n([\s\S]*?)```/g)) {
    const line = body
      .split('\n')
      .find((l) => (l.startsWith('./mvnw ') && l.includes(' -Dtest=')) || (l.startsWith('./gradlew ') && l.includes(' --tests ')));
    if (line) {
      const [wrapper, ...args] = line.split(/\s+/).filter(Boolean);
      return { tool: wrapper.slice(2), args };
    }
  }
  return undefined;
}
