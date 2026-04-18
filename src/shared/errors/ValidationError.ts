import { ValidationError as CommonValidationError } from "@yzay-network/common/errors";

export class ValidationError extends CommonValidationError {
  constructor(message = "Validation failed") {
    super(message);
    this.name = "ValidationError";
  }
}
