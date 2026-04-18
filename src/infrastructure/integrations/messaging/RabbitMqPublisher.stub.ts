import { RabbitMqPublisher } from "./RabbitMqPublisher.js";

import { Logger } from "#infra/logger/Logger.js";

export class RabbitMqPublisherStub implements RabbitMqPublisher {
  private readonly logger = new Logger("RabbitMqPublisherStub");

  async publish(eventName: string, payload: unknown): Promise<void> {
    this.logger.info("RabbitMQ publish seam", {
      eventName,
      payload,
      todo: "Replace with real RabbitMQ publisher when infra is available."
    });
  }
}
