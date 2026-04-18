import { PermissionError } from "@yzay-network/common/errors";

export class AuthorizationError extends PermissionError {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "AuthorizationError";
  }
}
