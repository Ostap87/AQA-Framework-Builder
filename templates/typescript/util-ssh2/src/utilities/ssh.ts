import ssh2 from 'ssh2';
import type { Client, ConnectConfig } from 'ssh2';

/** The result of a remote command: what it wrote and its exit code (null when a signal ended it). */
export interface ExecResult {
  stdout: string;
  stderr: string;
  code: number | null;
}

/**
 * An SSH connection (ssh2) for tests that check a server: run a command and read its output and exit code. Connect with
 * a password or a private key (`privateKey`), as for any SSH client.
 */
export class SshClient {
  private failure: Error | undefined;
  private readonly client: Client;

  private constructor(client: Client) {
    this.client = client;
    client.on('error', (error: Error) => {
      this.failure = error;
    });
  }

  static connect(config: ConnectConfig): Promise<SshClient> {
    return new Promise((resolve, reject) => {
      const client = new ssh2.Client();
      client.once('ready', () => {
        client.off('error', reject);
        resolve(new SshClient(client));
      });
      client.once('error', reject);
      client.connect({ readyTimeout: 10_000, ...config });
    });
  }

  exec(command: string): Promise<ExecResult> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.client.exec(command, (error, stream) => {
        if (error) {
          reject(error);
          return;
        }
        let stdout = '';
        let stderr = '';
        stream.on('data', (chunk: Buffer) => (stdout += chunk.toString('utf8')));
        stream.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString('utf8')));
        stream.once('close', (code: number | null) => resolve({ stdout, stderr, code }));
      });
    });
  }

  close(): void {
    this.client.end();
  }
}
