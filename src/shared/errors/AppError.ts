import { BaseError } from "@yzay-network/common/errors";

export class AppError extends BaseError {
  constructor(message: string, code = "APP_ERROR", statusCode = 500) {
    super(message, {
      code,
      http: {
        status: statusCode
      }
    });
    this.name = "AppError";
  }

  get code(): string {
    const code = this.options.code;
    return typeof code === "string" ? code : "APP_ERROR";
  }

  get statusCode(): number {
    const http = this.options.http as { status?: unknown } | undefined;
    return typeof http?.status === "number" ? http.status : 500;
  }
}
