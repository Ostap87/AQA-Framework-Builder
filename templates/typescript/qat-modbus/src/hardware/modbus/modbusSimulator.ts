import { once } from 'node:events';
import type { AddressInfo, Server } from 'node:net';
import { ServerTCP } from 'modbus-serial';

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
    const server = new ServerTCP(
      {
        getHoldingRegister: (address: number) => registers[checked(address)]!,
        setRegister: (address: number, value: number) => {
          registers[checked(address)] = value;
        },
      },
      { host: '127.0.0.1', port: 0, unitID: ModbusSimulator.UNIT_ID },
    );
    await once(server, 'initialized');
    // modbus-serial keeps its net.Server in `_server`; it is the only way to learn the port it got.
    const { port } = (server as unknown as { _server: Server })._server.address() as AddressInfo;
    return new ModbusSimulator(server, registers, port);
  }

  /** Sets a holding register, as the device would (a new measurement). */
  setRegister(address: number, value: number): void {
    this.registers[address] = value;
  }

  /** The value of a holding register, for example one the test commanded. */
  register(address: number): number {
    return this.registers[address]!;
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}
