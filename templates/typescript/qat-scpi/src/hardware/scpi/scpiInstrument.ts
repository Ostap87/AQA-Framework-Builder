import { Socket } from 'node:net';
import { DeviceError, Inbox } from '../qat/device.ts';
import type { Device } from '../qat/device.ts';

/**
 * An instrument (power supply, multimeter, oscilloscope, load) controlled with SCPI text commands over a raw TCP socket,
 * port 5025 by convention: one command per line, a query (ending in `?`) answers one line.
 */
export class ScpiInstrument implements Device {
  private socket: Socket | undefined;
  private readonly lines = new Inbox<string>();
  private buffer = '';

  constructor(
    readonly host: string,
    readonly port = 5025,
    readonly timeoutMs = 5_000,
  ) {}

  async open(): Promise<void> {
    const socket = new Socket();
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no connection within ${this.timeoutMs} ms`)), this.timeoutMs);
        socket.once('error', (error) => {
          clearTimeout(timer);
          reject(error);
        });
        socket.connect(this.port, this.host, () => {
          clearTimeout(timer);
          resolve();
        });
      });
    } catch (error) {
      socket.destroy();
      throw new DeviceError(`The SCPI instrument ${this.host}:${this.port} does not answer`, { cause: error });
    }
    socket.setEncoding('ascii');
    socket.on('error', () => socket.destroy());
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let end = this.buffer.indexOf('\n'); end >= 0; end = this.buffer.indexOf('\n')) {
        this.lines.push(this.buffer.slice(0, end).replace(/\r$/, ''));
        this.buffer = this.buffer.slice(end + 1);
      }
    });
    this.socket = socket;
  }

  /** The `*IDN?` answer: manufacturer, model, serial number, firmware. */
  identify(): Promise<string> {
    return this.query('*IDN?');
  }

  /** Sends a command that does not answer, for example `SOUR:VOLT 12`. */
  async write(command: string): Promise<void> {
    const socket = this.socket;
    if (socket === undefined) throw new DeviceError(`Open the SCPI instrument ${this.host} first`);
    await new Promise<void>((resolve, reject) =>
      socket.write(`${command}\n`, (error) =>
        error ? reject(new DeviceError(`Sending ${command} failed`, { cause: error })) : resolve(),
      ),
    );
  }

  /** Sends a query and returns its answer line. */
  async query(command: string): Promise<string> {
    await this.write(command);
    const answer = await this.lines.next(this.timeoutMs);
    if (answer === undefined) throw new DeviceError(`No answer to ${command} within ${this.timeoutMs} ms`);
    return answer.trim();
  }

  /** Sends a query and parses its answer as a number. */
  async queryNumber(command: string): Promise<number> {
    const answer = await this.query(command);
    const value = Number(answer);
    if (answer === '' || !Number.isFinite(value)) throw new DeviceError(`${command} answered ${answer}, not a number`);
    return value;
  }

  /** Reads the error queue (`SYST:ERR?`) until it answers `0,...` and returns the errors in order. */
  async errors(): Promise<string[]> {
    const errors: string[] = [];
    for (let i = 0; i < 100; i++) {
      const answer = await this.query('SYST:ERR?');
      if (answer.startsWith('0,') || answer.startsWith('+0,')) return errors;
      errors.push(answer);
    }
    throw new DeviceError('The error queue does not empty');
  }

  async close(): Promise<void> {
    const socket = this.socket;
    this.socket = undefined;
    if (socket === undefined) return;
    await new Promise<void>((resolve) => socket.end(() => resolve()));
    socket.destroy();
  }
}
