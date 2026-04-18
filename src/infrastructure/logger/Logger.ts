import { PinoLogger } from "@yzay-network/common/logger";

export class Logger {
  constructor(private readonly context: string) {}

  info(message: string, meta?: unknown): void {
    if (meta && typeof meta === "object") {
      PinoLogger.info({ context: this.context, ...(meta as Record<string, unknown>) }, message);
      return;
    }

    PinoLogger.info({ context: this.context, meta }, message);
  }

  warn(message: string, meta?: unknown): void {
    if (meta instanceof Error) {
      PinoLogger.warn(meta, `[${this.context}] ${message}`);
      return;
    }

    if (meta && typeof meta === "object") {
      PinoLogger.warn({ context: this.context, ...(meta as Record<string, unknown>) }, message);
      return;
    }

    PinoLogger.warn({ context: this.context, meta }, message);
  }

  error(message: string, meta?: unknown): void {
    if (meta instanceof Error) {
      PinoLogger.error(meta, `[${this.context}] ${message}`);
      return;
    }

    if (meta && typeof meta === "object") {
      PinoLogger.error({ context: this.context, ...(meta as Record<string, unknown>) }, message);
      return;
    }

    PinoLogger.error({ context: this.context, meta }, message);
  }
}
