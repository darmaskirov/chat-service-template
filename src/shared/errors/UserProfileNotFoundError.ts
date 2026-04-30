import { NotFoundError } from "#shared/errors/index.js";

export class UserProfileNotFoundError extends NotFoundError {
  constructor(message = "User profile was not found") {
    super(message);
    this.name = "UserProfileNotFoundError";
  }
}
