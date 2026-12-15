import { ServerTCP } from 'modbus-serial';
import { freePort } from '../qat/device.ts';

/** The Modbus exception "illegal data address" (code 2), which modbus-serial sends for a thrown `modbusErrorCode`. */
const illegalAddress = (address: number): Error =>
  Object.assign(new Error(`No holding register ${address}`), { modbusErrorCode: 0x02 });

/**
 * A Modbus TCP device in the test process (modbus-serial's server) on a free port of 127.0.0.1: a block of holding
 * registers the test sets and reads, so a procedure runs without a device. Unit id `ModbusSimulator.UNIT_ID`.
 */
export class ModbusSimulator {
  static readonly UNIT_ID = 1;

  private constructor(
    private readonly server: ServerTCP,
    private readonly registers: Uint16Array,
    readonly port: number,
  ) {}

  /** Starts a simulator with `registerCount` holding registers, all 0. */
  static async start(registerCount = 16): Promise<ModbusSimulator> {
    const registers = new Uint16Array(registerCount);
    const checked = (address: number): number => {
      if (address < 0 || address >= registers.length) throw illegalAddress(address);
      return address;
    };
    const read = (address: number): number => {
      const value = registers[address];
      if (value === undefined) throw illegalAddress(address);
      return value;
    };
    const vector = {
      getHoldingRegister: read,
      setRegister: (address: number, value: number) => {
        registers[checked(address)] = value;
      },
    };
    // modbus-serial reads port 0 as "not set" and listens on 502, so the simulator takes a free port first; another
    // process may bind it in between, then the simulator tries the next free port.
    for (let attempt = 1; ; attempt++) {
      const port = await freePort();
      const server = new ServerTCP(vector, { host: '127.0.0.1', port, unitID: ModbusSimulator.UNIT_ID });
      try {
        await new Promise<void>((resolve, reject) => {
          server.once('initialized', resolve);
          server.once('serverError', reject);
        });
        return new ModbusSimulator(server, registers, port);
      } catch (error) {
        if (attempt === 3 || (error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
      }
    }
  }

  /** Sets a holding register, as the device would (a new measurement). */
  setRegister(address: number, value: number): void {
    this.registers[address] = value;
  }

  /** The value of a holding register, for example one the test commanded. */
  register(address: number): number {
    const value = this.registers[address];
    if (value === undefined) throw new RangeError(`No holding register ${address}`);
    return value;
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}
