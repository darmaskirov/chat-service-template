import type { GraphQLFormattedError } from "graphql";

export interface ErrorOptions {
  code?: string;
  http?: {
    status?: number;
  };
  cause?: unknown;
}

export class BaseError extends Error {
  readonly options: ErrorOptions;

  constructor(message: string, options: ErrorOptions = {}) {
    super(message);
    this.name = new.target.name;
    this.options = options;
  }
}

export class ValidationError extends BaseError {
  constructor(message = "Validation error") {
    super(message, { code: "VALIDATION_ERROR", http: { status: 400 } });
  }
}

export class UnauthorizedError extends BaseError {
  constructor(message = "Unauthorized") {
    super(message, { code: "UNAUTHORIZED", http: { status: 401 } });
  }
}

export class PermissionError extends BaseError {
  constructor(message = "Forbidden") {
    super(message, { code: "FORBIDDEN", http: { status: 403 } });
  }
}

export class NotFoundError extends BaseError {
  constructor(message = "Not found") {
    super(message, { code: "NOT_FOUND", http: { status: 404 } });
  }
}

export function apolloErrorsAdapter(
  formattedError: GraphQLFormattedError,
  error: unknown
): GraphQLFormattedError {
  if (error instanceof BaseError) {
    return {
      ...formattedError,
      message: error.message,
      extensions: {
        ...formattedError.extensions,
        code: error.options.code ?? "APP_ERROR",
        http: error.options.http
      }
    };
  }

  return formattedError;
}
