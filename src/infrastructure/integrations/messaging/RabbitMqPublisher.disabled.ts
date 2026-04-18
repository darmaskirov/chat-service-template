import { RabbitMqPublisher } from "./RabbitMqPublisher.js";

import { Logger } from "#infra/logger/Logger.js";

export class DisabledRabbitMqPublisher implements RabbitMqPublisher {
  private readonly logger = new Logger("DisabledRabbitMqPublisher");

  async publish(eventName: string, _payload: unknown): Promise<void> {
    this.logger.info("RabbitMQ disabled; event skipped", {
      eventName
    });
  }

  async shutdown(): Promise<void> {
    return undefined;
  }
}
