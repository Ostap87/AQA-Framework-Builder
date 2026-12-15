import { DataType, MessageSecurityMode, OPCUAServer, SecurityPolicy, StatusCodes, Variant } from 'node-opcua';
import { freePort } from '../qat/device.ts';

/**
 * An OPC UA server in the test process (node-opcua) on a free port of 127.0.0.1 with Double variables under the string
 * node ids `Device/<name>` in the namespace `OpcUaSimulator.NAMESPACE_URI`, so a procedure runs in CI without the
 * device. Security mode None, anonymous access.
 */
export class OpcUaSimulator {
  static readonly NAMESPACE_URI = 'urn:qat:simulator:device';

  private constructor(
    private readonly server: OPCUAServer,
    private readonly values: Map<string, number>,
    readonly endpointUrl: string,
  ) {}

  /** Starts a server with one Double variable per entry of `variables` (name to initial value). */
  static async start(variables: Record<string, number>): Promise<OpcUaSimulator> {
    const port = await freePort();
    const server = new OPCUAServer({
      port,
      hostname: '127.0.0.1',
      resourcePath: '/qat',
      buildInfo: { productName: 'QAT simulated device', productUri: 'urn:qat', manufacturerName: 'QAT' },
      securityModes: [MessageSecurityMode.None],
      securityPolicies: [SecurityPolicy.None],
      allowAnonymous: true,
      disableDiscovery: true,
    });
    await server.initialize();
    const values = new Map(Object.entries(variables));
    const addressSpace = server.engine.addressSpace;
    if (!addressSpace) throw new Error('The OPC UA server has no address space after initialize()');
    const namespace = addressSpace.registerNamespace(OpcUaSimulator.NAMESPACE_URI);
    const device = namespace.addObject({ organizedBy: addressSpace.rootFolder.objects, browseName: 'Device' });
    for (const name of values.keys()) {
      namespace.addVariable({
        componentOf: device,
        browseName: name,
        nodeId: `s=Device/${name}`,
        dataType: 'Double',
        minimumSamplingInterval: 100,
        value: {
          get: () => new Variant({ dataType: DataType.Double, value: values.get(name) }),
          set: (variant: Variant) => {
            values.set(name, Number(variant.value));
            return StatusCodes.Good;
          },
        },
      });
    }
    await server.start();
    return new OpcUaSimulator(server, values, `opc.tcp://127.0.0.1:${port}/qat`);
  }

  /** Sets a variable, as the device would (a new measurement). */
  setValue(name: string, value: number): void {
    this.values.set(name, value);
  }

  /** The value of a variable, for example one the test wrote. */
  value(name: string): number {
    const value = this.values.get(name);
    if (value === undefined) throw new RangeError(`The simulator has no variable ${name}`);
    return value;
  }

  async close(): Promise<void> {
    await this.server.shutdown(0);
  }
}
