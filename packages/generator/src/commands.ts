/**
 * Build commands in the generated texts (plan 6a). Templates write the Maven Wrapper commands inside `{{#cmd}}…{{/cmd}}`;
 * with Gradle every command there is translated to the Gradle Wrapper (`gradleCommands`), with Maven the text stays as it is.
 * The profiles (`-Psmoke`, `-Pdocker`) and `-D` properties keep their names: the Gradle build reads the same ones.
 */

/** A Maven Wrapper call: the wrapper, then its arguments up to the end of the command (a quote, backtick, brace, pipe…). */
const CALL = /(\.\/|\.\\)?mvnw(\.cmd)?((?:[ \t]+(?:\$\{\{[^}]*\}\}|[^\s`'"(){}|&;<>\\])+)*)/g;

const WRAPPER: Record<string, string> = { './': './gradlew', '.\\': '.\\gradlew', '': 'gradlew' };

/** Maven goals and flags → Gradle tasks and flags (`null`: dropped). */
const TOKENS: Record<string, string | null> = {
  '-B': null,
  '-N': null,
  verify: 'check',
  'test-compile': 'testClasses',
  '-DskipTests': '-x test',
  'spotless:apply': 'spotlessApply',
  'spotless:check': 'spotlessCheck',
  'sonar:sonar': 'sonar',
  'serenity:aggregate': 'aggregate',
};

function translateArgs(args: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    // `test -pl <module dir> -am` → `:<module>:test` (Gradle builds the modules it depends on by itself).
    if (arg === '-pl' && i + 1 < args.length) {
      const project = args[i + 1]!.split('/').pop()!;
      const goal = out.lastIndexOf('test');
      if (goal >= 0) out[goal] = `:${project}:test`;
      else out.push(`:${project}:build`);
      i++;
      if (args[i + 1] === '-am') i++;
      continue;
    }
    if (arg === '-Dsurefire.failIfNoSpecifiedTests=false') continue;
    const test = /^-Dtest=(.+)$/.exec(arg);
    if (test) {
      out.push('--tests', test[1]!);
      continue;
    }
    if (arg in TOKENS) {
      const mapped = TOKENS[arg];
      if (mapped !== null && mapped !== undefined) out.push(mapped);
      continue;
    }
    out.push(arg);
  }
  return out;
}

/** Splits arguments on blanks, keeping a GitHub Actions expression (`${{ matrix.env }}`) in one piece. */
function splitArgs(text: string): string[] {
  return [...text.matchAll(/(?:\$\{\{[^}]*\}\}|\S)+/g)].map((m) => m[0]);
}

/** The Gradle Wrapper arguments for Maven Wrapper arguments (`['-B', 'verify', '-DskipTests']` → `['check', '-x', 'test']`). */
export function gradleArgs(mavenArgs: string[]): string[] {
  return translateArgs(mavenArgs).flatMap((arg) => (arg === '-x test' ? ['-x', 'test'] : [arg]));
}

/** The generic Maven wording around the commands → Gradle (longer phrases first); anything more specific is an `{{#if has.gradle}}`. */
const WORDING: [RegExp, string][] = [
  [/Maven Wrapper downloads Maven/g, 'Gradle Wrapper downloads Gradle'],
  [/with Maven and the Maven Wrapper/g, 'with Gradle and the Gradle Wrapper'],
  [/через Maven і Maven Wrapper/g, 'через Gradle і Gradle Wrapper'],
  [/JDK version Maven compiles/g, 'JDK version Gradle compiles'],
  [/downloads the right Maven\b/g, 'downloads the right Gradle'],
  [/якою Maven їх компілює/g, 'якою Gradle їх компілює'],
  [/завантажує потрібний Maven/g, 'завантажує потрібний Gradle'],
  [/Maven Wrapper/g, 'Gradle Wrapper'],
  [/Maven profiles/g, 'Gradle project properties'],
  [/Maven profile/g, 'Gradle project property'],
  [/Maven cache/g, 'Gradle cache'],
  [/Кеш Maven/g, 'Кеш Gradle'],
  [/a Surefire -javaagent/g, 'a -javaagent of the test JVM'],
  [/до Surefire як -javaagent/g, 'до тестової JVM як -javaagent'],
  [/Java agent in Surefire/g, 'Java agent in the test JVM'],
  [/the Maven dependencies/g, 'the Gradle dependencies'],
  [/no Maven dependencies/g, 'no dependencies'],
  [/Surefire JUnit XML/g, 'JUnit XML'],
  [/Surefire (reports?|results)\b/g, 'JUnit XML $1'],
  [/cache: maven$/gm, 'cache: gradle'],
];

/** Translates the Maven Wrapper commands in `text` (and the wording around them) to the Gradle Wrapper. */
export function gradleCommands(text: string): string {
  return WORDING.reduce((out, [from, to]) => out.replace(from, to), text)
    .replace(/[ \t]+"-Dsurefire\.failIfNoSpecifiedTests=false"/g, '')
    .replace(CALL, (_call, prefix: string | undefined, cmd: string | undefined, rest: string) => {
      const wrapper = WRAPPER[prefix ?? ''] + (cmd === undefined ? '' : prefix === '.\\' || prefix === undefined ? '.bat' : '');
      const lead = /^[ \t]*/.exec(rest)![0];
      const args = translateArgs(splitArgs(rest));
      // The Allure report comes from the Allure command line with Gradle (no Allure plugin in the build).
      if (args.includes('allure:serve')) return 'allure serve target/allure-results';
      if (args.includes('allure:report')) return 'allure generate target/allure-results -o target/allure-report --clean';
      return args.length ? `${wrapper}${lead}${args.join(' ')}` : wrapper;
    });
}
