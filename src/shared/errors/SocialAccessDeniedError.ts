import { AuthorizationError } from "./AuthorizationError.js";

export class SocialAccessDeniedError extends AuthorizationError {
  constructor(message = "Social graph denied the requested action") {
    super(message);
    this.name = "SocialAccessDeniedError";
  }
}
