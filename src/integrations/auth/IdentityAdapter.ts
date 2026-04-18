import { Actor } from "#shared/types/Actor.js";

export interface IdentityAdapter {
  resolveActorFromAuthHeader(authHeader?: string): Promise<Actor | null>;
  validateSocketToken(token?: string): Promise<Actor | null>;
}
