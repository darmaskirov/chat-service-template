import { NotFoundError } from "@yzay-network/common/errors";

export class UserProfileNotFoundError extends NotFoundError {
  constructor(message = "User profile was not found") {
    super(message);
    this.name = "UserProfileNotFoundError";
  }
}
