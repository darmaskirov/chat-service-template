import { PermissionError } from "#shared/errors/index.js";

export class SocialAccessDeniedError extends PermissionError {
  constructor(message = "Social graph denied the requested action") {
    super(message);
    this.name = "SocialAccessDeniedError";
  }
}
