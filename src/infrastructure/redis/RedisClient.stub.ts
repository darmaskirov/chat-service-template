import { Logger } from "../logger/Logger.js";

export class RedisClientStub {
  private readonly logger = new Logger("RedisClientStub");

  async connect(): Promise<void> {
    this.logger.info("Redis stub ready", {
      todo: "Replace with Redis pub/sub, presence, and unread fan-out."
    });
  }
}
