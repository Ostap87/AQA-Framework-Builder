import snmp from 'net-snmp';
import { DeviceError } from '../qat/device.ts';
import type { Device } from '../qat/device.ts';

/** One variable binding of an SNMP answer: the object identifier and its value as text or number. */
export interface SnmpValue {
  oid: string;
  value: string | number;
}

const SYS_DESCR = '1.3.6.1.2.1.1.1.0';

/**
 * A networked device read over SNMP v2c with net-snmp: a UPS, a PDU, a switch or anything with an SNMP agent. Values
 * are read by numeric OID; counters and gauges come back as numbers, octet strings as text.
 */
export class SnmpDevice implements Device {
  private session: snmp.Session | undefined;

  constructor(
    readonly host: string,
    readonly port = 161,
    readonly community = 'public',
    readonly timeoutMs = 5_000,
  ) {}

  async open(): Promise<void> {
    this.session = snmp.createSession(this.host, this.community, {
      port: this.port,
      version: snmp.Version2c,
      timeout: this.timeoutMs,
      retries: 1,
    });
    await this.get(SYS_DESCR);
  }

  async identify(): Promise<string> {
    return `snmp://${this.host}:${this.port} ${await this.get(SYS_DESCR)}`;
  }

  /** The value of one OID; rejects with a `DeviceError` when the agent has no such object. */
  async get(oid: string): Promise<string | number> {
    return (await this.one('get', oid)).value;
  }

  /** The value of one OID as a number (a counter, gauge or integer). */
  async getLong(oid: string): Promise<number> {
    const value = await this.get(oid);
    const number = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(number)) throw new DeviceError(`${oid} is not a number: ${value}`);
    return number;
  }

  /** The next object after `oid` in the agent's MIB (one step of an SNMP walk). */
  async getNext(oid: string): Promise<SnmpValue> {
    return this.one('getNext', oid);
  }

  close(): Promise<void> {
    this.session?.close();
    this.session = undefined;
    return Promise.resolve();
  }

  private async one(kind: 'get' | 'getNext', oid: string): Promise<SnmpValue> {
    const [varbind] = await this.request(kind, oid);
    if (varbind === undefined) throw new DeviceError(`SNMP ${kind} ${oid} on ${this.host} returned nothing`);
    return varbind;
  }

  private request(kind: 'get' | 'getNext', oid: string): Promise<SnmpValue[]> {
    const session = this.session;
    if (session === undefined) return Promise.reject(new DeviceError(`Open the SNMP device ${this.host} first`));
    return new Promise((resolve, reject) => {
      session[kind]([oid], (error, varbinds) => {
        if (error) {
          reject(new DeviceError(`SNMP ${kind} ${oid} on ${this.host}:${this.port} failed`, { cause: error }));
          return;
        }
        const values: SnmpValue[] = [];
        for (const varbind of varbinds ?? []) {
          if (snmp.isVarbindError(varbind)) {
            reject(new DeviceError(`SNMP ${kind} ${oid}: ${snmp.varbindError(varbind)}`));
            return;
          }
          const value: unknown = varbind.value;
          values.push({
            oid: varbind.oid,
            value: Buffer.isBuffer(value) ? value.toString('utf8') : (value as string | number),
          });
        }
        resolve(values);
      });
    });
  }
}
