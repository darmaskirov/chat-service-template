import { UnauthorizedError } from "@yzay-network/common/errors";

export class AuthenticationError extends UnauthorizedError {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "AuthenticationError";
  }
}
