import { GenericContainer, Wait } from 'testcontainers';
import { localContainer } from '../docker/localContainer.ts';

/**
 * RustFS, an S3-compatible server (Apache-2.0). MinIO no longer publishes images of its server, so the tests use this
 * one; the clients talk to it as to any S3 endpoint.
 */
export const S3_TEST_SERVER_IMAGE = 'rustfs/rustfs:1.0.7';
const S3_PORT = 9000;

/** A throwaway S3-compatible server in a container: its endpoint, keys and `stop()`. */
export interface S3TestServer {
  /** `http://host:port` of the S3 API. */
  readonly endpoint: string;
  readonly host: string;
  readonly port: number;
  readonly accessKey: string;
  readonly secretKey: string;
  stop(): Promise<void>;
}

/** Starts an S3-compatible server in a container (the first start pulls the image) with its own keys. */
export async function startS3TestServer(): Promise<S3TestServer> {
  const accessKey = 'test-access-key';
  const secretKey = 'test-secret-key';
  const container = await localContainer(GenericContainer, S3_TEST_SERVER_IMAGE)
    .withExposedPorts(S3_PORT)
    .withEnvironment({ RUSTFS_ACCESS_KEY: accessKey, RUSTFS_SECRET_KEY: secretKey })
    // `/health` answers before the S3 API does (which returns 503 for a moment); `/health/ready` waits for the API.
    .withWaitStrategy(Wait.forHttp('/health/ready', S3_PORT))
    .start();
  const host = container.getHost();
  const port = container.getMappedPort(S3_PORT);
  return {
    endpoint: `http://${host}:${port}`,
    host,
    port,
    accessKey,
    secretKey,
    stop: async () => {
      await container.stop();
    },
  };
}
