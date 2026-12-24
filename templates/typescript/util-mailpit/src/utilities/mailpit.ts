import { GenericContainer, Wait } from 'testcontainers';
import { localContainer } from '../docker/localContainer.ts';

/** Mailpit (MIT): an SMTP server that keeps every message and shows them through a REST API. */
export const MAILPIT_IMAGE = 'axllent/mailpit:v1.35.1';
const SMTP_PORT = 1025;
const HTTP_PORT = 8025;

export interface MailAddress {
  Name: string;
  Address: string;
}

/** A message in a list (`GET /api/v1/messages` and `/api/v1/search`). */
export interface MailSummary {
  ID: string;
  MessageID: string;
  From: MailAddress;
  To: MailAddress[];
  Subject: string;
  Snippet: string;
  Attachments: number;
}

/** A whole message (`GET /api/v1/message/{id}`). */
export interface Mail {
  ID: string;
  MessageID: string;
  From: MailAddress;
  To: MailAddress[];
  Cc: MailAddress[];
  Subject: string;
  Text: string;
  HTML: string;
  Attachments: { FileName: string; ContentType: string; Size: number }[];
}

/** The REST API of a Mailpit server. */
export class MailpitClient {
  readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  /** The newest messages first; `query` uses Mailpit's search syntax (`subject:"Order 1" to:anna@example.com`). */
  async messages(query?: string): Promise<MailSummary[]> {
    const path = query === undefined ? '/api/v1/messages' : `/api/v1/search?query=${encodeURIComponent(query)}`;
    const body = (await this.request('GET', path)) as { messages: MailSummary[] };
    return body.messages;
  }

  async message(id: string): Promise<Mail> {
    return (await this.request('GET', `/api/v1/message/${encodeURIComponent(id)}`)) as Mail;
  }

  /** Waits until a message matches `query` and returns it; fails after `timeoutMs`. */
  async waitForMessage(query: string, timeoutMs = 10_000): Promise<Mail> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const [found] = await this.messages(query);
      if (found) return this.message(found.ID);
      if (Date.now() >= deadline) throw new Error(`No message matches ${query} within ${timeoutMs} ms`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  async deleteAll(): Promise<void> {
    await this.request('DELETE', '/api/v1/messages');
  }

  /** Sends a message through Mailpit's HTTP API, without an SMTP client; returns its ID. */
  async send(mail: { from: string; to: string[]; subject: string; text: string }): Promise<string> {
    const body = (await this.request('POST', '/api/v1/send', {
      From: { Email: mail.from },
      To: mail.to.map((address) => ({ Email: address })),
      Subject: mail.subject,
      Text: mail.text,
    })) as { ID: string };
    return body.ID;
  }

  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`Mailpit ${method} ${path}: ${response.status} ${await response.text()}`);
    // A DELETE answers with plain text (`ok`), the rest with JSON.
    return response.headers.get('content-type')?.includes('json') ? ((await response.json()) as unknown) : undefined;
  }
}

/** A throwaway Mailpit server in a container: where to send (SMTP) and the client to read. */
export interface MailpitServer {
  readonly smtpHost: string;
  readonly smtpPort: number;
  readonly client: MailpitClient;
  stop(): Promise<void>;
}

/** Starts Mailpit in a container (the first start pulls the image); SMTP accepts any sender without a login. */
export async function startMailpit(): Promise<MailpitServer> {
  const container = await localContainer(GenericContainer, MAILPIT_IMAGE)
    .withExposedPorts(SMTP_PORT, HTTP_PORT)
    .withWaitStrategy(Wait.forHttp('/readyz', HTTP_PORT))
    .start();
  const host = container.getHost();
  return {
    smtpHost: host,
    smtpPort: container.getMappedPort(SMTP_PORT),
    client: new MailpitClient(`http://${host}:${container.getMappedPort(HTTP_PORT)}`),
    stop: async () => {
      await container.stop();
    },
  };
}
