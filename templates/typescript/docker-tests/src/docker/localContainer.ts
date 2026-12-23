import { existsSync } from 'node:fs';
import { GenericContainer, getContainerRuntimeClient } from 'testcontainers';
import type { InspectResult, StartedTestContainer } from 'testcontainers';

const LOOPBACK = '127.0.0.1';
// Not ::1: the ports are published on the IPv4 address only.
const LOOPBACK_HOSTS = ['localhost', LOOPBACK];
// The labels by which Testcontainers itself finds Ryuk, the container that removes what a killed run leaves behind.
const RYUK_LABEL = 'org.testcontainers.ryuk';
const SESSION_LABEL = 'org.testcontainers.session-id';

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

/** Says which ports the engine was told to publish beyond 127.0.0.1; undefined if none. */
async function openPorts(containerId: string): Promise<string | undefined> {
  const { container } = await getContainerRuntimeClient();
  const { Config: config, HostConfig: hostConfig } = await container.inspect(container.getById(containerId));
  const bindings = (hostConfig.PortBindings ?? {}) as PortBindings;
  const open = Object.keys(bindings).filter((port) => !bindings[port]?.every(({ HostIp }) => HostIp === LOOPBACK));
  if (hostConfig.PublishAllPorts) open.push('all exposed ports');
  if (open.length === 0) return undefined;
  const ports = open.join(', ');
  return `The container (${config.Image}) would publish ${ports} beyond ${LOOPBACK}; check localContainer.ts.`;
}

async function assertLoopbackOnly(containerId: string): Promise<void> {
  const problem = await openPorts(containerId);
  if (problem !== undefined) throw new Error(problem);
}

/** Fails before the container starts, and removes it, if a port would be open. */
async function checkCreated(containerId: string): Promise<void> {
  if (!(await localEngine())) return;
  try {
    await assertLoopbackOnly(containerId);
  } catch (error) {
    const { container } = await getContainerRuntimeClient();
    await container.remove(container.getById(containerId));
    throw error;
  }
}

/** The running Ryuk containers: the session of each by its container ID. */
async function runningRyuks(): Promise<Map<string, string | undefined>> {
  const { container } = await getContainerRuntimeClient();
  const ryuks = (await container.list()).filter(({ Labels: labels }) => labels[RYUK_LABEL] === 'true');
  return new Map(ryuks.map(({ Id: id, Labels: labels }) => [id, labels[SESSION_LABEL]]));
}

const openRyuks = new Set<string>();
const reportedRyuks = new Set<string>();

/**
 * Checks the Ryuk that a started container uses: it can remove anything in the engine and asks for no login. Fails if
 * its port is open, or if it cannot be found. A Ryuk that was running before belongs to another run, which still needs
 * it: that one only causes a warning.
 */
async function checkRyuk(session: string | undefined, runningBefore: Map<string, unknown>): Promise<void> {
  if (process.env['TESTCONTAINERS_RYUK_DISABLED'] === 'true') return;
  const ryuk = [...(await runningRyuks())].find(([, ryukSession]) => ryukSession === session)?.[0];
  if (session === undefined || ryuk === undefined) {
    throw new Error('Cannot find the Ryuk container of Testcontainers to check its port; check localContainer.ts.');
  }
  const problem = await openPorts(ryuk);
  if (problem === undefined) return;
  if (!runningBefore.has(ryuk) || openRyuks.has(ryuk)) {
    openRyuks.add(ryuk);
    throw new Error(problem);
  }
  if (reportedRyuks.has(ryuk)) return;
  reportedRyuks.add(ryuk);
  process.emitWarning(
    `localContainer.ts: Ryuk, the clean-up container of Testcontainers, was already running (${ryuk.slice(0, 12)}) ` +
      'and its port is open on every interface. It ends by itself after the last run that uses it.',
  );
}

/** The protected members of GenericContainer that the hooks below use. */
interface HookedContainer {
  hostConfig: { PortBindings?: unknown };
  beforeContainerCreated?: () => Promise<void>;
  containerCreated?: (containerId: string) => Promise<void>;
}

async function bindToLoopback(container: HookedContainer): Promise<void> {
  if (!(await localEngine())) return;
  const bindings = (container.hostConfig.PortBindings ?? {}) as PortBindings;
  container.hostConfig.PortBindings = Object.fromEntries(
    Object.entries(bindings).map(([port, hosts]) => [port, hosts?.map((host) => ({ ...host, HostIp: LOOPBACK }))]),
  );
}

const ownHooks = new WeakSet<object>();

/**
 * Sets two hooks on the GenericContainer from which a class descends, for the containers that Testcontainers creates
 * itself: Ryuk and the SSH server of `exposeHostPorts`. A module may bring a testcontainers package of its own with
 * another GenericContainer. Hooks that are already there still run; a class with its own `beforeContainerCreated` keeps
 * that one instead, and its ports are left alone.
 */
function hookBaseClass(Container: { prototype: object }): void {
  let base = Container.prototype;
  for (;;) {
    const parent = Object.getPrototypeOf(base) as object;
    // Object.prototype, the end of the chain.
    if (Object.getPrototypeOf(parent) === null) break;
    base = parent;
  }
  const hooks = base as HookedContainer;
  const { beforeContainerCreated: before, containerCreated: created } = hooks;
  if (!before || !ownHooks.has(before)) {
    hooks.beforeContainerCreated = async function (this: HookedContainer) {
      await before?.call(this);
      await bindToLoopback(this);
    };
    ownHooks.add(hooks.beforeContainerCreated);
  }
  if (!created || !ownHooks.has(created)) {
    hooks.containerCreated = async function (this: HookedContainer, containerId: string) {
      await created?.call(this, containerId);
      if (this.beforeContainerCreated && ownHooks.has(this.beforeContainerCreated)) await checkCreated(containerId);
    };
    ownHooks.add(hooks.containerCreated);
  }
}

hookBaseClass(GenericContainer);

/**
 * Creates a container of a Testcontainers class (GenericContainer or one of a module) that publishes its ports on
 * 127.0.0.1 only when the engine is local. Testcontainers itself publishes them on every interface, which stays so with
 * a remote engine, with Testcontainers Cloud and when the tests run in a container: they could not reach the ports
 * otherwise. With Docker Engine before 28.0.0, hosts in the same network segment can reach ports on 127.0.0.1 too.
 *
 * Testcontainers has no option for the address, so a subclass sets it in the `beforeContainerCreated` hook, after the
 * module has added its ports. The result is checked before the container starts and again afterwards: if a new version
 * of Testcontainers ignores the hook, the start fails instead of opening the ports to the network. Ryuk is checked the
 * same way. `getHost()` and the URLs of the started container then use 127.0.0.1 too.
 */
export function localContainer<C extends { start(): Promise<unknown> }>(
  Container: new (image: string) => C,
  image: string,
): C {
  // A module may bring a testcontainers package of its own, whose types TypeScript keeps apart from this one's.
  const Base = Container as unknown as new (image: string) => GenericContainer;
  hookBaseClass(Base);

  class LocalContainer extends Base {
    protected override async beforeContainerCreated(): Promise<void> {
      await super.beforeContainerCreated?.();
      // Again: the hooks of Kafka, LocalStack and the Google Cloud emulators do not call the one of the base class.
      await bindToLoopback(this as unknown as HookedContainer);
    }

    protected override async containerCreated(containerId: string): Promise<void> {
      await super.containerCreated?.(containerId);
      await checkCreated(containerId);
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
      if (!(await localEngine())) return super.start();
      const ryuksBefore = await runningRyuks();
      const started = await super.start();
      try {
        await assertLoopbackOnly(started.getId());
        // Without automatic clean-up, and for a container kept for reuse, Testcontainers starts no Ryuk.
        if (this.autoCleanup && !this.reuse) await checkRyuk(started.getLabels()[SESSION_LABEL], ryuksBefore);
      } catch (error) {
        await started.stop();
        throw error;
      }
      return started;
    }
  }

  return new LocalContainer(image) as unknown as C;
}
