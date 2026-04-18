import { AppError } from "./AppError.js";

export class UpstreamUnavailableError extends AppError {
  constructor(message = "Upstream service is unavailable") {
    super(message, "UPSTREAM_UNAVAILABLE", 503);
    this.name = "UpstreamUnavailableError";
  }
}
