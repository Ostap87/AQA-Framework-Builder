import { SerialPortMock } from 'serialport';

/** The firmware of the fake: the answer line to one command line. */
export type Firmware = (command: string) => string;

let created = 0;

/**
 * A device behind a serial port in memory: serialport's `SerialPortMock` on a mock port whose other end answers every
 * command line with `firmware(command)`. Hand `link` to a `SerialDevice`; `written` lists the commands it received.
 */
export class SerialSimulator {
  readonly link: SerialPortMock;
  readonly written: string[] = [];

  constructor(private readonly firmware: Firmware) {
    const path = `/dev/qat-simulated-${++created}`;
    SerialPortMock.binding.createPort(path, { echo: false, record: false });
    this.link = new SerialPortMock({ path, baudRate: 115_200, autoOpen: false });
    this.link.on('open', () => {
      // An open SerialPortMock has its binding.
      if (this.link.port) this.answer(this.link.port);
    });
  }

  private answer(binding: NonNullable<SerialPortMock['port']>): void {
    const write = binding.write.bind(binding);
    let pending = '';
    binding.write = async (buffer: Buffer) => {
      await write(buffer);
      pending += buffer.toString('utf8');
      for (let end = pending.indexOf('\n'); end >= 0; end = pending.indexOf('\n')) {
        const command = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        this.written.push(command);
        binding.emitData(`${this.firmware(command)}\r\n`);
      }
    };
  }
}
