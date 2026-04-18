import fs from "node:fs";
import path from "node:path";

import grpc from "@grpc/grpc-js";
import protoLoader from "@grpc/proto-loader";

import { GrpcBridge } from "./GrpcBridge.js";

import { Logger } from "#infra/logger/Logger.js";
import { UpstreamUnavailableError } from "#shared/errors/UpstreamUnavailableError.js";

export interface GrpcBridgeConfig {
  target: string;
  protoPath: string;
  packageName: string;
  serviceName: string;
  methodName: string;
}

type GenericClient = grpc.Client & Record<string, unknown>;

export class ProtoGrpcBridge implements GrpcBridge {
  private readonly logger = new Logger("ProtoGrpcBridge");
  private readonly client: GenericClient;

  constructor(private readonly config: GrpcBridgeConfig) {
    const absoluteProtoPath = path.resolve(config.protoPath);
    if (!fs.existsSync(absoluteProtoPath)) {
      throw new UpstreamUnavailableError(`gRPC proto not found: ${absoluteProtoPath}`);
    }

    const packageDefinition = protoLoader.loadSync(absoluteProtoPath, {
      keepCase: true,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true
    });
    const loaded = grpc.loadPackageDefinition(packageDefinition) as Record<string, unknown>;
    const grpcPackage = this.readNamespace(loaded, config.packageName);
    const ServiceCtor = this.readNamespace(
      grpcPackage,
      config.serviceName
    ) as unknown as grpc.ServiceClientConstructor;

    this.client = new ServiceCtor(config.target, grpc.credentials.createInsecure()) as GenericClient;
  }

  async notify(eventName: string, payload: unknown): Promise<void> {
    const method = this.client[this.config.methodName];
    if (typeof method !== "function") {
      throw new UpstreamUnavailableError(
        `gRPC method ${this.config.serviceName}.${this.config.methodName} is not available`
      );
    }

    const request = {
      eventName,
      payloadJson: JSON.stringify(payload),
      publishedAt: new Date().toISOString()
    };

    await new Promise<void>((resolve, reject) => {
      (method as Function).call(this.client, request, (error: grpc.ServiceError | null) => {
        if (error) {
          this.logger.warn("gRPC notify failed", {
            eventName,
            message: error.message
          });
          reject(new UpstreamUnavailableError(`gRPC notify failed for ${eventName}`));
          return;
        }

        resolve();
      });
    });
  }

  async shutdown(): Promise<void> {
    this.client.close();
  }

  private readNamespace(root: Record<string, unknown>, dottedPath: string): Record<string, unknown> {
    return dottedPath.split(".").reduce<Record<string, unknown>>((current, key) => {
      const next = current[key];
      if (!next || typeof next !== "object") {
        throw new UpstreamUnavailableError(`gRPC namespace not found: ${dottedPath}`);
      }

      return next as Record<string, unknown>;
    }, root);
  }
}
