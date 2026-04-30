import { IdentityAdapter } from "#adapters/auth/IdentityAdapter.js";
import { Actor } from "#shared/types/Actor.js";

export class SocketAuthMiddleware {
  constructor(private readonly identityAdapter: IdentityAdapter) {}

  async authenticate(payload: { token?: string }): Promise<Actor | null> {
    // Keep the socket auth shape aligned with the Bearer JWT flow by default.
    return this.identityAdapter.validateSocketToken(payload.token);
  }
}
