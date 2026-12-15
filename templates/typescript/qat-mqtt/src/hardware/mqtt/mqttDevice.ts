import { connectAsync } from 'mqtt';
import type { MqttClient } from 'mqtt';
import { DeviceError, Inbox } from '../qat/device.ts';
import type { Device } from '../qat/device.ts';

/** A received MQTT message with a text payload. */
export interface MqttMessage {
  topic: string;
  payload: string;
}

/**
 * A device or gateway that publishes telemetry and takes commands over MQTT 3.1.1 (MQTT.js). The station subscribes to
 * topic filters (`+` and `#` wildcards) and reads the received messages in order with `receive`.
 */
export class MqttDevice implements Device {
  private client: MqttClient | undefined;
  private readonly inbox = new Inbox<MqttMessage>();

  constructor(
    readonly url: string,
    readonly clientId: string,
    readonly timeoutMs = 10_000,
  ) {}

  async open(): Promise<void> {
    try {
      this.client = await connectAsync(this.url, {
        clientId: this.clientId,
        protocolVersion: 4,
        connectTimeout: this.timeoutMs,
        reconnectPeriod: 0,
      });
    } catch (error) {
      throw new DeviceError(`The MQTT broker ${this.url} does not accept ${this.clientId}`, { cause: error });
    }
    this.client.on('message', (topic, payload) => this.inbox.push({ topic, payload: payload.toString('utf8') }));
  }

  identify(): Promise<string> {
    return Promise.resolve(`${this.url} as ${this.clientId}`);
  }

  /** Subscribes to a topic filter at QoS 1. */
  async subscribe(topicFilter: string): Promise<void> {
    const granted = await this.connected().subscribeAsync(topicFilter, { qos: 1 });
    if (granted.some((grant) => grant.qos === 128)) {
      throw new DeviceError(`The broker refused the subscription to ${topicFilter}`);
    }
  }

  /** Publishes a text payload at QoS 1 (resolves once the broker acknowledged it). */
  async publish(topic: string, payload: string): Promise<void> {
    await this.connected().publishAsync(topic, payload, { qos: 1 });
  }

  /** The next received message, or `undefined` when none arrives within `timeoutMs`. */
  receive(timeoutMs = this.timeoutMs): Promise<MqttMessage | undefined> {
    return this.inbox.next(timeoutMs);
  }

  async close(): Promise<void> {
    const client = this.client;
    this.client = undefined;
    await client?.endAsync();
  }

  private connected(): MqttClient {
    if (this.client === undefined) throw new DeviceError(`Open the MQTT device ${this.clientId} first`);
    return this.client;
  }
}
