import { AttributeIds, DataType, MessageSecurityMode, OPCUAClient, SecurityPolicy, StatusCodes } from 'node-opcua';
import type { ClientSession } from 'node-opcua';
import { DeviceError } from '../qat/device.ts';
import type { Device } from '../qat/device.ts';

/**
 * A device or PLC with an OPC UA server, read and written with node-opcua. Variables are addressed by their string node
 * id in one namespace, given by its URI, so the index the server assigns does not matter. The connection uses security
 * mode None; a bench server that requires signing needs `securityMode` and `securityPolicy` set in `open()`.
 */
export class OpcUaDevice implements Device {
  private client: OPCUAClient | undefined;
  private session: ClientSession | undefined;
  private namespaceIndex = -1;

  constructor(
    readonly endpointUrl: string,
    readonly namespaceUri: string,
  ) {}

  async open(): Promise<void> {
    const client = OPCUAClient.create({
      applicationName: 'qat-station',
      endpointMustExist: false,
      securityMode: MessageSecurityMode.None,
      securityPolicy: SecurityPolicy.None,
      connectionStrategy: { maxRetry: 1, initialDelay: 200, maxDelay: 1_000 },
    });
    try {
      await client.connect(this.endpointUrl);
      this.session = await client.createSession();
    } catch (error) {
      await client.disconnect();
      throw new DeviceError(`The OPC UA server ${this.endpointUrl} does not answer`, { cause: error });
    }
    this.client = client;
    const namespaces = await this.session.readNamespaceArray();
    this.namespaceIndex = namespaces.indexOf(this.namespaceUri);
    if (this.namespaceIndex < 0) {
      await this.close();
      throw new DeviceError(`The OPC UA server ${this.endpointUrl} has no namespace ${this.namespaceUri}`);
    }
  }

  identify(): Promise<string> {
    return Promise.resolve(this.endpointUrl);
  }

  /** Reads a numeric variable by its string node id, for example `Device/Temperature`. */
  async readDouble(identifier: string): Promise<number> {
    const nodeId = this.nodeId(identifier);
    const value = await this.connected().read({ nodeId, attributeId: AttributeIds.Value });
    if (value.statusCode.isNotGood())
      throw new DeviceError(`Reading ${nodeId} returned ${value.statusCode.toString()}`);
    const number = Number(value.value.value);
    if (!Number.isFinite(number)) throw new DeviceError(`${nodeId} is not a number: ${String(value.value.value)}`);
    return number;
  }

  /** Writes a Double variable by its string node id. */
  async writeDouble(identifier: string, value: number): Promise<void> {
    const nodeId = this.nodeId(identifier);
    const status = await this.connected().write({
      nodeId,
      attributeId: AttributeIds.Value,
      value: { value: { dataType: DataType.Double, value } },
    });
    if (status !== StatusCodes.Good) throw new DeviceError(`Writing ${nodeId} returned ${status.toString()}`);
  }

  async close(): Promise<void> {
    const { client, session } = this;
    this.session = undefined;
    this.client = undefined;
    await session?.close();
    await client?.disconnect();
  }

  private connected(): ClientSession {
    if (this.session === undefined) throw new DeviceError(`Open the OPC UA device ${this.endpointUrl} first`);
    return this.session;
  }

  private nodeId(identifier: string): string {
    return `ns=${this.namespaceIndex};s=${identifier}`;
  }
}
