import { NotFoundError as CommonNotFoundError } from "@yzay-network/common/errors";

export class NotFoundError extends CommonNotFoundError {
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}
