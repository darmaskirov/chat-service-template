import { GrpcBridge } from "./GrpcBridge.js";

import { Logger } from "#infra/logger/Logger.js";

export class DisabledGrpcBridge implements GrpcBridge {
  private readonly logger = new Logger("DisabledGrpcBridge");

  async notify(eventName: string, _payload: unknown): Promise<void> {
    this.logger.info("gRPC disabled; event skipped", {
      eventName
    });
  }

  async shutdown(): Promise<void> {
    return undefined;
  }
}
