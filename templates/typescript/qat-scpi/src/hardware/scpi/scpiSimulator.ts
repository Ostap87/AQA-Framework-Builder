import { createServer } from 'node:net';
import type { AddressInfo, Server, Socket } from 'node:net';

/**
 * A programmable DC power supply that speaks SCPI on a free port of 127.0.0.1, so a procedure runs without the
 * instrument. It knows `*IDN?`, `*RST`, `*CLS`, `SOUR:VOLT`, `OUTP`, `MEAS:VOLT:DC?` and `SYST:ERR?` (short and long
 * forms); any other command queues the SCPI error `-113,"Undefined header"`, as a real instrument does.
 */
export class ScpiSimulator {
  static readonly IDN = 'QAT,Simulated PSU,SN0001,1.2.3';

  private voltage = 0;
  private output = false;
  private readonly errorQueue: string[] = [];
  private readonly sockets = new Set<Socket>();

  private constructor(private readonly server: Server) {
    server.on('connection', (socket) => this.serve(socket));
  }

  static async start(): Promise<ScpiSimulator> {
    const simulator = new ScpiSimulator(createServer());
    await new Promise<void>((resolve, reject) => {
      simulator.server.once('error', reject);
      simulator.server.listen(0, '127.0.0.1', () => resolve());
    });
    return simulator;
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  /** Whether the output is on, for example after the procedure switched it on. */
  get outputOn(): boolean {
    return this.output;
  }

  async close(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }

  private serve(socket: Socket): void {
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    socket.setEncoding('ascii');
    let buffer = '';
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      for (let end = buffer.indexOf('\n'); end >= 0; end = buffer.indexOf('\n')) {
        const answer = this.handle(buffer.slice(0, end).trim());
        buffer = buffer.slice(end + 1);
        if (answer !== undefined) socket.write(`${answer}\n`);
      }
    });
  }

  private handle(line: string): string | undefined {
    if (line === '') return undefined;
    const [rawHeader = '', ...rest] = line.split(/\s+/);
    const header = rawHeader.replace(/^:/, '').toUpperCase();
    const argument = rest.join(' ').toUpperCase();
    switch (header) {
      case '*IDN?':
        return ScpiSimulator.IDN;
      case '*RST':
        this.voltage = 0;
        this.output = false;
        return undefined;
      case '*CLS':
        this.errorQueue.length = 0;
        return undefined;
      case 'SOUR:VOLT':
      case 'SOURCE:VOLTAGE': {
        const value = Number(argument);
        if (argument === '' || !Number.isFinite(value)) this.errorQueue.push(`-104,"Data type error;${argument}"`);
        else this.voltage = value;
        return undefined;
      }
      case 'SOUR:VOLT?':
      case 'SOURCE:VOLTAGE?':
        return String(this.voltage);
      case 'OUTP':
      case 'OUTPUT':
        if (argument === 'ON' || argument === '1') this.output = true;
        else if (argument === 'OFF' || argument === '0') this.output = false;
        else this.errorQueue.push(`-104,"Data type error;${argument}"`);
        return undefined;
      case 'OUTP?':
      case 'OUTPUT?':
        return this.output ? '1' : '0';
      case 'MEAS:VOLT:DC?':
      case 'MEASURE:VOLTAGE:DC?':
      case 'MEAS:VOLT?':
        // A loaded supply reads a little under its set point; an off output reads 0.
        return this.output ? (this.voltage * 0.998).toFixed(4) : '0.0000';
      case 'SYST:ERR?':
      case 'SYSTEM:ERROR?':
        return this.errorQueue.shift() ?? '0,"No error"';
      default:
        this.errorQueue.push(`-113,"Undefined header;${line}"`);
        return undefined;
    }
  }
}
