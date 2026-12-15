import modbus from 'modbus-serial';
import { DeviceError } from '../qat/device.ts';
import type { Device } from '../qat/device.ts';

/**
 * A device that speaks Modbus TCP (a PLC, a power supply, a meter), read and commanded through its holding registers with
 * modbus-serial. Registers are unsigned 16-bit values; scale them to engineering units in the test (for example a
 * register in 10 mV steps divided by 100 is volts).
 */
export class ModbusDevice implements Device {
  // modbus-serial is CommonJS: its default export is the module, whose default is the client class.
  private readonly client = new modbus.default();

  constructor(
    readonly host: string,
    readonly port = 502,
    readonly unitId = 1,
    readonly timeoutMs = 5_000,
  ) {}

  async open(): Promise<void> {
    try {
      await this.client.connectTCP(this.host, { port: this.port });
    } catch (error) {
      throw new DeviceError(`The Modbus device ${this.host}:${this.port} does not answer`, { cause: error });
    }
    this.client.setID(this.unitId);
    this.client.setTimeout(this.timeoutMs);
  }

  identify(): Promise<string> {
    return Promise.resolve(`modbus-tcp://${this.host}:${this.port}/${this.unitId}`);
  }

  /** Reads `count` holding registers from `address` as unsigned 16-bit values. */
  async readHoldingRegisters(address: number, count: number): Promise<number[]> {
    try {
      return (await this.client.readHoldingRegisters(address, count)).data;
    } catch (error) {
      throw new DeviceError(`Reading ${count} holding register(s) at ${address} failed`, { cause: error });
    }
  }

  /** Reads one holding register. */
  async readHoldingRegister(address: number): Promise<number> {
    const [value] = await this.readHoldingRegisters(address, 1);
    if (value === undefined) throw new DeviceError(`The Modbus device returned no holding register at ${address}`);
    return value;
  }

  /** Writes one holding register (function code 6). */
  async writeHoldingRegister(address: number, value: number): Promise<void> {
    try {
      await this.client.writeRegister(address, value);
    } catch (error) {
      throw new DeviceError(`Writing ${value} to holding register ${address} failed`, { cause: error });
    }
  }

  async close(): Promise<void> {
    if (!this.client.isOpen) return;
    await new Promise<void>((resolve) => this.client.close(() => resolve()));
  }
}
