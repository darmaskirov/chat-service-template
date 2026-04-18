import amqp, { Channel, ChannelModel } from "amqplib";

import { RabbitMqPublisher } from "./RabbitMqPublisher.js";

import { Logger } from "#infra/logger/Logger.js";

export interface RabbitMqPublisherConfig {
  url: string;
  exchange: string;
  exchangeType: "direct" | "fanout" | "headers" | "topic";
  routingKeyPrefix?: string;
  durable: boolean;
}

export class AmqpRabbitMqPublisher implements RabbitMqPublisher {
  private readonly logger = new Logger("AmqpRabbitMqPublisher");
  private connection?: ChannelModel;
  private channel?: Channel;
  private connectPromise?: Promise<void>;

  constructor(private readonly config: RabbitMqPublisherConfig) {}

  async publish(eventName: string, payload: unknown): Promise<void> {
    await this.ensureConnected();
    const routingKey = this.config.routingKeyPrefix
      ? `${this.config.routingKeyPrefix}.${eventName}`
      : eventName;
    const body = Buffer.from(
      JSON.stringify({
        eventName,
        payload,
        publishedAt: new Date().toISOString()
      })
    );

    this.channel?.publish(this.config.exchange, routingKey, body, {
      persistent: this.config.durable,
      contentType: "application/json"
    });
  }

  async shutdown(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
    this.channel = undefined;
    this.connection = undefined;
    this.connectPromise = undefined;
  }

  private async ensureConnected(): Promise<void> {
    if (this.channel) {
      return;
    }

    if (!this.connectPromise) {
      this.connectPromise = this.connect();
    }

    await this.connectPromise;
  }

  private async connect(): Promise<void> {
    const connection = await amqp.connect(this.config.url);
    this.connection = connection;
    connection.on("error", (error) => {
      this.logger.warn("RabbitMQ connection error", {
        message: error.message
      });
      this.channel = undefined;
      this.connection = undefined;
      this.connectPromise = undefined;
    });
    connection.on("close", () => {
      this.channel = undefined;
      this.connection = undefined;
      this.connectPromise = undefined;
    });
    this.channel = await connection.createChannel();
    await this.channel.assertExchange(this.config.exchange, this.config.exchangeType, {
      durable: this.config.durable
    });
  }
}
