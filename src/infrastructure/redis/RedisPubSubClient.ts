import { createClient, type RedisClientType } from "redis";

import { Logger } from "../logger/Logger.js";

export type RedisMessageHandler = (message: string) => Promise<void> | void;

export class RedisPubSubClient {
  private readonly logger = new Logger("RedisPubSubClient");
  private publisher?: RedisClientType;
  private subscriber?: RedisClientType;
  private connected = false;
  private enabled = false;

  constructor(
    private readonly redisUrl: string,
    private readonly redisEnabled: boolean
  ) {}

  async connect(): Promise<void> {
    if (!this.redisEnabled) {
      this.logger.info("Redis fan-out disabled", {
        todo: "Enable REDIS_ENABLED=true to activate multi-instance WS broadcasts."
      });
      return;
    }

    if (this.connected) {
      return;
    }

    try {
      this.publisher = createClient({ url: this.redisUrl });
      this.publisher.on("error", (error) => {
        this.logger.warn("Redis publisher error", {
          message: error instanceof Error ? error.message : String(error)
        });
      });
      await this.publisher.connect();

      this.subscriber = this.publisher.duplicate();
      this.subscriber.on("error", (error) => {
        this.logger.warn("Redis subscriber error", {
          message: error instanceof Error ? error.message : String(error)
        });
      });
      await this.subscriber.connect();

      this.connected = true;
      this.enabled = true;
      this.logger.info("Redis pub/sub ready", { redisUrl: this.redisUrl });
    } catch (error) {
      this.enabled = false;
      this.connected = false;
      this.logger.warn("Redis unavailable, continuing without distributed fan-out", {
        redisUrl: this.redisUrl,
        message: error instanceof Error ? error.message : String(error)
      });

      try {
        await this.publisher?.quit();
      } catch {}

      try {
        await this.subscriber?.quit();
      } catch {}

      this.publisher = undefined;
      this.subscriber = undefined;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  async publish(channel: string, payload: string): Promise<void> {
    if (!this.enabled || !this.publisher) {
      return;
    }

    await this.publisher.publish(channel, payload);
  }

  async subscribe(channel: string, handler: RedisMessageHandler): Promise<void> {
    if (!this.enabled || !this.subscriber) {
      return;
    }

    await this.subscriber.subscribe(channel, (message) => {
      void Promise.resolve(handler(message));
    });
  }

  async disconnect(): Promise<void> {
    if (!this.publisher && !this.subscriber) {
      return;
    }

    try {
      await this.subscriber?.quit();
    } catch {}

    try {
      await this.publisher?.quit();
    } catch {}

    this.publisher = undefined;
    this.subscriber = undefined;
    this.connected = false;
    this.enabled = false;
    this.logger.info("Redis pub/sub disconnected");
  }
}
