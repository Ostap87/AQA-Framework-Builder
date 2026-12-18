import { ReadlineParser, SerialPort } from 'serialport';
import type { SerialPortMock } from 'serialport';
import { DeviceError, Inbox } from '../qat/device.ts';
import type { Device } from '../qat/device.ts';

/** A serial port of serialport: a real one (`SerialPort`) or the library's in-memory `SerialPortMock`. */
export type SerialLink = SerialPort | SerialPortMock;

/**
 * A device with a line-based text console on a serial port (RS-232, RS-485 or a USB virtual COM port): firmware,
 * a bootloader, a bench controller. One command per line, one answer line per command.
 */
export class SerialDevice implements Device {
  private readonly lines = new Inbox<string>();

  constructor(
    private readonly link: SerialLink,
    readonly timeoutMs = 5_000,
  ) {
    link
      .pipe(new ReadlineParser({ delimiter: '\n' }))
      .on('data', (line: string) => this.lines.push(line.replace(/\r$/, '')));
  }

  /** The device on a real port, for example `SerialDevice.at('COM3', 115200)` or `SerialDevice.at('/dev/ttyUSB0')`. */
  static at(path: string, baudRate = 115_200): SerialDevice {
    return new SerialDevice(new SerialPort({ path, baudRate, autoOpen: false }));
  }

  async open(): Promise<void> {
    await new Promise<void>((resolve, reject) =>
      this.link.open((error) =>
        error ? reject(new DeviceError(`Cannot open the serial port ${this.link.path}`, { cause: error })) : resolve(),
      ),
    );
  }

  identify(): Promise<string> {
    return Promise.resolve(`serial:${this.link.path}`);
  }

  /** Sends one command line and returns the answer line. */
  async query(command: string): Promise<string> {
    await new Promise<void>((resolve, reject) => {
      this.link.write(`${command}\n`, (error) =>
        error ? reject(new DeviceError(`Writing ${command} to ${this.link.path} failed`, { cause: error })) : resolve(),
      );
    });
    const answer = await this.lines.next(this.timeoutMs);
    if (answer === undefined) throw new DeviceError(`No answer to ${command} within ${this.timeoutMs} ms`);
    return answer.trim();
  }

  /** Sends one command line and parses the answer as a number. */
  async queryNumber(command: string): Promise<number> {
    const answer = await this.query(command);
    const value = Number(answer);
    if (answer === '' || !Number.isFinite(value)) throw new DeviceError(`${command} answered ${answer}, not a number`);
    return value;
  }

  async close(): Promise<void> {
    if (!this.link.isOpen) return;
    await new Promise<void>((resolve) => this.link.close(() => resolve()));
  }
}
