import snmp from 'net-snmp';
import { freePort } from '../qat/device.ts';

interface Agent {
  getMib(): {
    registerProvider(provider: object): void;
    setScalarValue(name: string, value: string | number): void;
  };
  getAuthorizer(): { addCommunity(community: string): void };
  close(callback?: () => void): void;
}

/**
 * An SNMP v2c agent in the test process (net-snmp) on a free UDP port of 127.0.0.1 that answers `get` and `getNext` for
 * the scalar objects the test puts, so an SNMP procedure runs without the device. It always has `sysDescr`
 * (`SnmpSimulator.SYS_DESCR`) and `sysName` (`SnmpSimulator.SYS_NAME`).
 */
export class SnmpSimulator {
  static readonly COMMUNITY = 'public';
  static readonly SYS_DESCR = '1.3.6.1.2.1.1.1.0';
  static readonly SYS_NAME = '1.3.6.1.2.1.1.5.0';

  private constructor(
    private readonly agent: Agent,
    readonly port: number,
  ) {}

  static async start(): Promise<SnmpSimulator> {
    const port = await freePort('udp');
    const agent = snmp.createAgent(
      {
        port,
        address: '127.0.0.1',
        disableAuthorization: false,
        accessControlModelType: snmp.AccessControlModelType.None,
      },
      () => {},
    ) as Agent;
    agent.getAuthorizer().addCommunity(SnmpSimulator.COMMUNITY);
    const simulator = new SnmpSimulator(agent, port);
    simulator.put(SnmpSimulator.SYS_DESCR, 'QAT simulated UPS, firmware 1.2.3');
    simulator.put(SnmpSimulator.SYS_NAME, 'dut-1');
    return simulator;
  }

  /** Puts a scalar object: text becomes an OctetString, a number an Integer. */
  put(oid: string, value: string | number): void {
    this.register(oid, typeof value === 'number' ? snmp.ObjectType.Integer : snmp.ObjectType.OctetString, value);
  }

  /** Puts a scalar object of type Counter32 (an error or packet counter). */
  putCounter(oid: string, value: number): void {
    this.register(oid, snmp.ObjectType.Counter32, value);
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.agent.close(() => resolve()));
  }

  private register(oid: string, scalarType: snmp.ObjectType, value: string | number): void {
    if (!oid.endsWith('.0')) throw new RangeError(`A scalar instance OID ends with .0: ${oid}`);
    const mib = this.agent.getMib();
    const name = `qat-${oid}`;
    mib.registerProvider({
      name,
      type: snmp.MibProviderType.Scalar,
      oid: oid.slice(0, -2),
      scalarType,
      maxAccess: snmp.MaxAccess['read-only'],
    });
    mib.setScalarValue(name, value);
  }
}
