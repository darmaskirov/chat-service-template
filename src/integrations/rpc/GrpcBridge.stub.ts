import { GrpcBridge } from "./GrpcBridge.js";

import { Logger } from "#infra/logger/Logger.js";

export class GrpcBridgeStub implements GrpcBridge {
  private readonly logger = new Logger("GrpcBridgeStub");

  async notify(eventName: string, payload: unknown): Promise<void> {
    this.logger.info("gRPC bridge seam", {
      eventName,
      payload,
      todo: "Replace with real gRPC client/server integration when infra is available."
    });
  }
}
