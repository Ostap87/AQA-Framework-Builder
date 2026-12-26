import type { ProcessInfo } from './command-limit.mjs';

type Env = Record<string, string | undefined>;
/** Where the hooks are, where they write, and when (ms since the epoch). */
export interface Stacks {
  hooks: string;
  dir: string;
  at: number;
}

export function redact(text: string, env?: Env): string;
export function commandLine(command: string, args: readonly string[], env?: Env): string;
export function shortCommand(text: string, env?: Env): string;
export function startLine(line: string, at: number): string;
export function endLine(line: string, outcome: { code: number; error?: Error }, startedAt: number, at: number, env?: Env): string;
export function writeLogLine(logPath: string, line: string): void;
export function installHooks(dir: string): string;
export function stackTime(now: number, commandLimitMs: number, comboDeadline: number | undefined): number | undefined;
export function stackEnvironment(env: Env, stacks: Stacks | undefined): Env;
export function collectStacks(dir: string | undefined, tree: readonly ProcessInfo[], env?: Env): string;
export function otherProcesses(processes: readonly ProcessInfo[], tree: readonly ProcessInfo[], since: number): (ProcessInfo & { orphan: boolean })[];
