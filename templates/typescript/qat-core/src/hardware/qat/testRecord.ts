import { mkdir, writeFile } from 'node:fs/promises';
import { hostname, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { Limits, passed, worst } from './limits.ts';
import type { Outcome } from './limits.ts';

/** One recorded measurement: what was measured, the value, the limits it was judged against and the verdict. */
export interface Measurement {
  readonly name: string;
  readonly value: number;
  readonly limits: Limits;
  readonly outcome: Outcome;
  readonly takenAt: Date;
}

/** The measurement as one line, for example `supply voltage = 12 V [11.4 .. 12.6] V -> PASS`. */
export function describeMeasurement(m: Measurement): string {
  return `${m.name} = ${m.value}${m.limits.unit === '' ? '' : ` ${m.limits.unit}`} ${m.limits.describe()} -> ${m.outcome}`;
}

/** The test station a record was produced on and the operator who ran it. */
export interface TestStation {
  readonly station: string;
  readonly operator: string;
}

/** The station of this process: `QAT_STATION` and `QAT_OPERATOR`, else the host name and the user name. */
export function currentStation(): TestStation {
  const setting = (name: string, fallback: () => string): string => {
    const value = process.env[name]?.trim();
    return value ? value : fallback();
  };
  return {
    station: setting('QAT_STATION', () => hostname() || 'unknown-station'),
    operator: setting('QAT_OPERATOR', () => {
      try {
        return userInfo().username || 'unknown-operator';
      } catch {
        return 'unknown-operator';
      }
    }),
  };
}

/** Where `write()` stores records: `QAT_RECORDS_DIR`, else `test-results/qat-records` of the working folder. */
export function recordsDir(): string {
  return resolve(process.env['QAT_RECORDS_DIR']?.trim() || join('test-results', 'qat-records'));
}

/**
 * The record of one qualification or acceptance procedure run against one device: who ran it where, against which unit,
 * every measurement with its limits and verdict, and the overall outcome. Modelled on the test record of OpenHTF.
 *
 * Measurements are collected softly: a failed measurement does not stop the procedure. Call `assertPassed()` at the end;
 * it fails once and lists every failed measurement. `write()` stores the record as JSON, so a station keeps the
 * evidence of every unit it tested.
 *
 * ```ts
 * const record = TestRecord.start('psu-acceptance', await dut.identify());
 * record.measure('output voltage', await dut.readVoltage(), Limits.between(11.4, 12.6, 'V'));
 * record.check('firmware version', (await dut.firmware()) === '1.2.3');
 * await record.finish().write();
 * record.assertPassed();
 * ```
 */
export class TestRecord {
  private readonly items: Measurement[] = [];
  private finishedAt: Date | undefined;
  readonly startedAt = new Date();

  private constructor(
    readonly procedure: string,
    readonly dut: string,
    readonly station: TestStation,
  ) {}

  /** Starts the record of `procedure` on the device `dut` at `station` (the current station by default). */
  static start(procedure: string, dut: string, station: TestStation = currentStation()): TestRecord {
    if (procedure.trim() === '') throw new RangeError('A test record needs a procedure name');
    return new TestRecord(procedure, dut, station);
  }

  /** Records a numeric measurement against its limits and returns it; a failure is kept, not thrown. */
  measure(name: string, value: number, limits: Limits): Measurement {
    const measurement: Measurement = { name, value, limits, outcome: limits.evaluate(value), takenAt: new Date() };
    this.items.push(measurement);
    return measurement;
  }

  /** Records a pass/fail check (1 passes, 0 fails) and returns it; a failure is kept, not thrown. */
  check(name: string, ok: boolean): Measurement {
    return this.measure(name, ok ? 1 : 0, Limits.between(1, 1));
  }

  /** Marks the end of the procedure (the first call counts) and returns this record. */
  finish(): this {
    this.finishedAt ??= new Date();
    return this;
  }

  get measurements(): readonly Measurement[] {
    return [...this.items];
  }

  /** The worst outcome of all measurements; a record without measurements passes. */
  get outcome(): Outcome {
    return this.items.reduce<Outcome>((outcome, m) => worst(outcome, m.outcome), 'PASS');
  }

  /** Throws with every failed measurement listed when the outcome is FAIL; MARGINAL passes. */
  assertPassed(): void {
    const failed = this.items.filter((m) => !passed(m.outcome)).map(describeMeasurement);
    if (failed.length > 0) {
      throw new Error(
        `${this.procedure} on ${this.dut} failed ${failed.length} measurement(s):\n  ${failed.join('\n  ')}`,
      );
    }
  }

  /** The record as plain data (`JSON.stringify` uses it); an infinite limit becomes the text `Infinity`. */
  toJSON(): object {
    const number = (value: number): number | string => (Number.isFinite(value) ? value : String(value));
    return {
      procedure: this.procedure,
      dut: this.dut,
      station: this.station.station,
      operator: this.station.operator,
      startedAt: this.startedAt.toISOString(),
      finishedAt: this.finishedAt?.toISOString() ?? '',
      outcome: this.outcome,
      measurements: this.items.map((m) => ({
        name: m.name,
        value: number(m.value),
        unit: m.limits.unit,
        low: number(m.limits.low),
        high: number(m.limits.high),
        marginal: m.limits.marginal,
        outcome: m.outcome,
        takenAt: m.takenAt.toISOString(),
      })),
    };
  }

  /**
   * Writes the record as JSON to `<recordsDir()>/<procedure>.json` (a repeated run of the procedure gets `-2`, `-3`,
   * ...) and returns the path of the file.
   */
  async write(dir = recordsDir()): Promise<string> {
    await mkdir(dir, { recursive: true });
    const base = this.procedure.replace(/[^A-Za-z0-9._-]+/g, '-');
    const json = `${JSON.stringify(this, null, 2)}\n`;
    for (let attempt = 1; ; attempt++) {
      const file = join(dir, `${base}${attempt === 1 ? '' : `-${attempt}`}.json`);
      try {
        await writeFile(file, json, { encoding: 'utf8', flag: 'wx' });
        return file;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      }
    }
  }
}
