import { createSocket } from 'node:dgram';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';

/**
 * A device under test (DUT) or an instrument the station talks to. A test opens it, identifies it for the test record,
 * takes measurements through the protocol-specific methods of the implementation and closes it in `finally`:
 *
 * ```ts
 * const dut = new ModbusDevice('192.168.0.10');
 * await dut.open();
 * try {
 *   // measure
 * } finally {
 *   await dut.close();
 * }
 * ```
 */
export interface Device {
  /** Connects to the device; rejects with a `DeviceError` when the device does not answer. */
  open(): Promise<void>;
  /** A short identity for the test record: model, serial number, firmware version or the address. */
  identify(): Promise<string>;
  /** Disconnects from the device; closing a device that is not open does nothing. */
  close(): Promise<void>;
}

/** A device that does not answer, answers with an error or answers something that is not what the protocol expects. */
export class DeviceError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DeviceError';
  }
}

/**
 * The text lines or messages a connection received and nobody has read yet, in order, so an answer that arrives before
 * the test awaits it is not lost.
 */
export class Inbox<T> {
  private readonly items: T[] = [];
  private readonly waiting: ((item: T) => void)[] = [];

  push(item: T): void {
    const waiter = this.waiting.shift();
    if (waiter) waiter(item);
    else this.items.push(item);
  }

  /** The next item, or `undefined` when none arrives within `timeoutMs`. */
  next(timeoutMs: number): Promise<T | undefined> {
    if (this.items.length > 0) return Promise.resolve(this.items.shift());
    return new Promise((resolve) => {
      const waiter = (item: T) => {
        clearTimeout(timer);
        resolve(item);
      };
      const timer = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(waiter), 1);
        resolve(undefined);
      }, timeoutMs);
      this.waiting.push(waiter);
    });
  }
}

/**
 * A free TCP or UDP port of 127.0.0.1 for a simulator whose library cannot listen on port 0 itself. Another process may
 * take the port before the simulator binds it; that is rare, and the simulator then fails to start.
 */
export async function freePort(protocol: 'tcp' | 'udp' = 'tcp'): Promise<number> {
  if (protocol === 'udp') {
    const socket = createSocket('udp4');
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject);
      socket.bind(0, '127.0.0.1', () => resolve());
    });
    const { port } = socket.address();
    await new Promise<void>((resolve) => socket.close(() => resolve()));
    return port;
  }
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}
