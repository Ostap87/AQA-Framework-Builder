import type { EventEmitter } from 'node:events';

export interface ProcessInfo {
  pid: number;
  ppid: number;
  created: number;
  name: string;
  executable: string;
  command: string;
}
type Env = Record<string, string | undefined>;

export const MARK_VARIABLE: string;
export function commandTimeoutMinutes(comboMinutes: number, env?: Env): number;
export function markedEnvironment(env?: Env, mark?: string): Env;
export function gradleEnvironment(env: Env, registry: string): Env;
export function listProcesses(platform?: NodeJS.Platform): ProcessInfo[];
export function processTree(roots: readonly number[], processes: readonly ProcessInfo[]): ProcessInfo[];
export function startedSince(known: readonly (ProcessInfo & { killed?: number })[], processes: readonly ProcessInfo[]): ProcessInfo[];
export function gradleDaemons(registry: string | undefined, processes: readonly ProcessInfo[]): number[];
export function markedProcesses(processes: readonly ProcessInfo[], mark?: string, platform?: NodeJS.Platform): number[];
export function threadDump(jvm: ProcessInfo, timeoutMs?: number): string;
export function stopCommand(pid: number, options: { reason: string; dumpPath?: string; registry?: string; mark?: string; stacks?: string; since?: number; env?: Env; list?: () => ProcessInfo[] }): ProcessInfo[];
export function waitForCommand(
  child: EventEmitter,
  options: { ms: number; label: string; stop: (reason: string) => void; onTimeout?: (message: string) => void; unwindMs?: number },
): Promise<{ code: number; error?: Error }>;
