import { IdentityAdapter } from "#infra/integrations/auth/IdentityAdapter.js";
import { Actor } from "#shared/types/Actor.js";

export class SocketAuthMiddleware {
  constructor(private readonly identityAdapter: IdentityAdapter) {}

  async authenticate(payload: { token?: string }): Promise<Actor | null> {
    // TODO: support legacy-compatible auth payload variants if sessionIndex becomes mandatory.
    return this.identityAdapter.validateSocketToken(payload.token);
  }
}
