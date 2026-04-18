import { PermissionError } from "@yzay-network/common/errors";

export class SocialAccessDeniedError extends PermissionError {
  constructor(message = "Social graph denied the requested action") {
    super(message);
    this.name = "SocialAccessDeniedError";
  }
}
