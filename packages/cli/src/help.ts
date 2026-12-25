import { closest, LANGUAGES } from '@fb/engine';
import { CHANGELOG_USAGE } from './changelog/command.ts';
import { FRESHNESS_USAGE } from './freshness/command.ts';
import { METRICS_USAGE } from './metrics/command.ts';
import { STATUS_USAGE } from './status/command.ts';
import { UPGRADE_USAGE } from './upgrade/command.ts';
import { VALIDATE_USAGE } from './validate/command.ts';

const GENERATE_USAGE = `Usage: fb generate --selection <file.json> --out <dir> [--language <id>] [--preset <id>] [--zip] [--catalog <dir>] [--templates <dir>]

  Generates a project from a selection of catalog options. Libraries and tools (also the build tool) are chosen in the
  selection file, not by flags.
  --selection  JSON file with the selection: the wizard's export, a bare selection (project, structure, choices)
               or a generated project's framework-builder.json
  --out        output directory; the project goes to <dir>/<artifactId>/ (or <dir>/<artifactId>.zip with --zip)
  --preset     domain preset id (e.g. medical, finance; see catalog/java/presets): adds its recommended options to the
               selection, as choosing the domain in the wizard does; a "preset" key in the file alone only labels the domain
  --language   ${LANGUAGES.join(', ')} (default: the selection's "language", else java); it picks the default catalog and
               template directories
  --zip        write a ZIP archive instead of a directory tree
  --catalog    catalog directory (default: catalog/<language> in the repository)
  --templates  template directory (default: templates/<language> in the repository)
  Exit codes: 0 done, 1 error, 2 invalid selection, 64 wrong command line.
`;

/** Every command of `fb`: one line for the overview and its own usage text. */
const COMMANDS: Record<string, { summary: string; usage: string }> = {
  generate: { summary: 'generate a project from a selection file', usage: GENERATE_USAGE },
  upgrade: { summary: 'upgrade a generated project, keeping your edits', usage: UPGRADE_USAGE },
  validate: { summary: 'check the catalog, the templates and the harness combos', usage: VALIDATE_USAGE },
  changelog: { summary: 'draft, add, render or compare the catalog changelog', usage: CHANGELOG_USAGE },
  freshness: { summary: 'look for newer releases of the catalog versions', usage: FRESHNESS_USAGE },
  status: { summary: 'report archived, renamed or inactive upstream projects', usage: STATUS_USAGE },
  metrics: { summary: 'collect GitHub metrics and package downloads', usage: METRICS_USAGE },
};

const OVERVIEW = `Usage: fb <command> [options]

${Object.entries(COMMANDS).map(([name, c]) => `  ${name.padEnd(10)} ${c.summary}`).join('\n')}

Run "fb <command> --help" for the options of a command (from the repository: npm run fb -- <command> --help).
`;

const usageOf = (name: string | undefined) => (name !== undefined && Object.hasOwn(COMMANDS, name) ? COMMANDS[name]!.usage : undefined);
const isHelp = (arg: string) => arg === '--help' || arg === '-h';
const suggestion = (word: string, known: Iterable<string>) => {
  const near = closest(word, known);
  return near === undefined ? '' : ` Did you mean "${near}"?`;
};

function unknownCommand(name: string): string {
  return `Unknown command ${JSON.stringify(name)}.${suggestion(name, Object.keys(COMMANDS))}\n${OVERVIEW}`;
}

/**
 * What to print before any command runs: `text` to stdout for a help request, `error` to stderr for a missing or an
 * unknown command, undefined when the command shall run. `--help` counts anywhere before `--`.
 */
export function helpFor(argv: string[]): { text: string } | { error: string } | undefined {
  const [command, ...rest] = argv;
  if (command === undefined) return { error: `Missing command.\n${OVERVIEW}` };
  if (isHelp(command)) return { text: OVERVIEW };
  if (command === 'help') {
    const topic = rest.find((arg) => !isHelp(arg));
    if (topic === undefined) return { text: OVERVIEW };
    const usage = usageOf(topic);
    return usage === undefined ? { error: unknownCommand(topic) } : { text: usage };
  }
  const usage = usageOf(command);
  if (usage === undefined) return { error: unknownCommand(command) };
  const end = rest.indexOf('--');
  return (end === -1 ? rest : rest.slice(0, end)).some(isHelp) ? { text: usage } : undefined;
}

/** The text for a wrong command line of `command`: what is wrong, then the usage of that command. */
export function usageErrorText(command: string, message: string): string {
  const usage = usageOf(command) ?? OVERVIEW;
  // Node's own message goes on about positional arguments that start with a dash.
  const flag = /^Unknown option '(-[^']*)'/.exec(message)?.[1];
  const flags = new Set(usage.match(/--[a-z][a-z-]*/g));
  const text = flag === undefined ? message : `Unknown option "${flag}" of fb ${command}.${suggestion(flag, flags)}`;
  return `${text}\n${usage}`;
}
