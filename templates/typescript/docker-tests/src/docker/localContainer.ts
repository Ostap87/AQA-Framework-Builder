import { existsSync } from 'node:fs';
import { GenericContainer, getContainerRuntimeClient } from 'testcontainers';
import type { InspectResult, StartedTestContainer } from 'testcontainers';

const LOOPBACK = '127.0.0.1';
// Not ::1: the ports are published on the IPv4 address only.
const LOOPBACK_HOSTS = ['localhost', LOOPBACK];

/** How the tests reach the container engine. */
export interface EngineConnection {
  /** The host on which Testcontainers looks for the published ports. */
  containerHost: string;
  /** The Unix socket or the Windows named pipe of the engine; unset with a TCP connection. */
  socketPath?: unknown;
  /** The host of a TCP connection to the engine; unset with a socket. */
  engineHost?: unknown;
  /** The version that the engine reports. */
  serverVersion: string;
  /** Whether the tests themselves run in a container. */
  inContainer: boolean;
}

/**
 * Whether the engine runs on this machine, so that the tests reach a port published on 127.0.0.1. The agent of
 * Testcontainers Cloud also answers on localhost, but its containers run elsewhere: its version tells it apart. An SSH
 * tunnel of your own to a remote engine looks local.
 */
export function isLocalEngine(engine: EngineConnection): boolean {
  const { containerHost, socketPath, engineHost, serverVersion, inContainer } = engine;
  if (typeof socketPath !== 'string' && typeof engineHost !== 'string') {
    throw new Error('Cannot tell whether the container engine is local: the Docker client has no socket and no host.');
  }
  if (inContainer || serverVersion.includes('testcontainerscloud')) return false;
  if (!LOOPBACK_HOSTS.includes(containerHost.toLowerCase())) return false;
  return typeof engineHost !== 'string' || LOOPBACK_HOSTS.includes(engineHost.toLowerCase());
}

async function localEngine(): Promise<boolean> {
  const { container, info } = await getContainerRuntimeClient();
  const modem = container.dockerode.modem as { socketPath?: unknown; host?: unknown };
  return isLocalEngine({
    containerHost: info.containerRuntime.host,
    socketPath: modem.socketPath,
    engineHost: modem.host,
    // Typed as a number, but Docker reports text such as 29.1.0.
    serverVersion: String(info.containerRuntime.serverVersion),
    // The files that Docker and Podman put into every container.
    inContainer: existsSync('/.dockerenv') || existsSync('/run/.containerenv'),
  });
}

/** Port bindings of the Docker API: `{ '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: '0' }] }`. */
type PortBindings = Record<string, { HostIp?: string; HostPort?: string }[] | null>;

/** Fails unless the engine was told to publish every port of the container on 127.0.0.1. */
async function assertLoopbackOnly(containerId: string): Promise<void> {
  const { container } = await getContainerRuntimeClient();
  const { HostConfig: hostConfig } = await container.inspect(container.getById(containerId));
  const bindings = (hostConfig.PortBindings ?? {}) as PortBindings;
  const open = Object.keys(bindings).filter((port) => !bindings[port]?.every(({ HostIp }) => HostIp === LOOPBACK));
  if (hostConfig.PublishAllPorts) open.push('all exposed ports');
  if (open.length > 0) {
    throw new Error(`The container would publish ${open.join(', ')} beyond ${LOOPBACK}; check localContainer.ts.`);
  }
}

/**
 * Creates a container of a Testcontainers class (GenericContainer or one of a module) that publishes its ports on
 * 127.0.0.1 only when the engine is local. Testcontainers itself publishes them on every interface, which stays so with
 * a remote engine, with Testcontainers Cloud and when the tests run in a container: they could not reach the ports
 * otherwise. With Docker Engine before 28.0.0, hosts in the same network segment can reach ports on 127.0.0.1 too.
 *
 * Testcontainers has no option for the address, so a subclass sets it in the `beforeContainerCreated` hook, after the
 * module has added its ports. The result is checked before the container starts and again afterwards: if a new version
 * of Testcontainers ignores the hook, the start fails instead of opening the ports to the network. `getHost()` and the
 * URLs of the started container then use 127.0.0.1 too.
 */
export function localContainer<C extends { start(): Promise<unknown> }>(
  Container: new (image: string) => C,
  image: string,
): C {
  // A module may bring a testcontainers package of its own, whose types TypeScript keeps apart from this one's.
  const Base = Container as unknown as new (image: string) => GenericContainer;

  class LocalContainer extends Base {
    protected override async beforeContainerCreated(): Promise<void> {
      await super.beforeContainerCreated?.();
      if (!(await localEngine())) return;
      const bindings = (this.hostConfig.PortBindings ?? {}) as PortBindings;
      this.hostConfig.PortBindings = Object.fromEntries(
        Object.entries(bindings).map(([port, hosts]) => [port, hosts?.map((host) => ({ ...host, HostIp: LOOPBACK }))]),
      );
    }

    protected override async containerCreated(containerId: string): Promise<void> {
      await super.containerCreated?.(containerId);
      if (!(await localEngine())) return;
      try {
        await assertLoopbackOnly(containerId);
      } catch (error) {
        const { container } = await getContainerRuntimeClient();
        await container.remove(container.getById(containerId));
        throw error;
      }
    }

    protected override async containerStarted(
      container: StartedTestContainer,
      inspectResult: InspectResult,
      reused: boolean,
    ): Promise<void> {
      // The host in every URL of the container, and the address Kafka advertises: localhost can mean ::1 first, where
      // nothing listens (the Kafka client then loses about two seconds per attempt and times out).
      if (await localEngine()) container.getHost = () => LOOPBACK;
      await super.containerStarted?.(container, inspectResult, reused);
    }

    override async start(): Promise<StartedTestContainer> {
      const started = await super.start();
      if (!(await localEngine())) return started;
      try {
        await assertLoopbackOnly(started.getId());
      } catch (error) {
        await started.stop();
        throw error;
      }
      return started;
    }
  }

  return new LocalContainer(image) as unknown as C;
}
