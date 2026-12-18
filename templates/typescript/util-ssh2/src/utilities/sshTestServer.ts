import type { AddressInfo } from 'node:net';
import ssh2 from 'ssh2';
import type { Connection, Server } from 'ssh2';

/** What the test server accepts and how it answers: one fixed output per command. */
export interface SshTestServerOptions {
  username: string;
  password: string;
  /** Command → its standard output; any other command writes an error and exits with code 127. */
  commands: Record<string, string>;
}

/**
 * An SSH server in the test process (ssh2's Server) on a free local port, with a new host key per start; it accepts
 * one user with a password and answers commands from a table. Use it to test the SSH client code without a real host.
 */
export class SshTestServer {
  private readonly server: Server;
  private readonly connections: Set<Connection>;
  readonly port: number;

  private constructor(server: Server, connections: Set<Connection>, port: number) {
    this.server = server;
    this.connections = connections;
    this.port = port;
  }

  static async start(options: SshTestServerOptions): Promise<SshTestServer> {
    const hostKey = ssh2.utils.generateKeyPairSync('ed25519').private;
    const connections = new Set<Connection>();
    const server = new ssh2.Server({ hostKeys: [hostKey] }, (client) => {
      connections.add(client);
      client.once('close', () => connections.delete(client));
      client.on('error', () => {
        // A client that drops the connection is not a server error.
      });
      client.on('authentication', (context) => {
        if (
          context.method === 'password' &&
          context.username === options.username &&
          context.password === options.password
        ) {
          context.accept();
        } else {
          context.reject(['password']);
        }
      });
      client.on('ready', () => {
        client.on('session', (acceptSession) => {
          acceptSession().once('exec', (acceptExec, _reject, info) => {
            const stream = acceptExec();
            const output = options.commands[info.command];
            if (output === undefined) {
              stream.stderr.write(`unknown command: ${info.command}\n`);
              stream.exit(127);
            } else {
              stream.write(output);
              stream.exit(0);
            }
            stream.end();
          });
        });
      });
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
    return new SshTestServer(server, connections, (server.address() as AddressInfo).port);
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => {
      for (const connection of this.connections) connection.end();
      this.server.close(() => resolve());
    });
  }
}
