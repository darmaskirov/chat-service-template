import jwt from "jsonwebtoken";

import { IdentityAdapter } from "./IdentityAdapter.js";
import { SessionValidator } from "./SessionValidator.js";

import { AuthenticationError } from "#shared/errors/AuthenticationError.js";
import { Actor } from "#shared/types/Actor.js";

interface LegacyJwtPayload {
  user?: {
    userId?: string;
    login?: string;
    sId?: string | number;
  };
  iat?: number;
  exp?: number;
  iss?: string;
  aud?: string | string[];
}

export class JwtIdentityAdapter implements IdentityAdapter {
  constructor(
    private readonly jwtSecret: string,
    private readonly jwtIssuer?: string,
    private readonly jwtAudience?: string,
    private readonly sessionValidator?: SessionValidator
  ) {}

  async resolveActorFromAuthHeader(authHeader?: string): Promise<Actor | null> {
    if (!authHeader) {
      return null;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      throw new AuthenticationError("Authorization header must use Bearer token");
    }

    return this.verify(match[1].trim());
  }

  async validateSocketToken(token?: string): Promise<Actor | null> {
    if (!token) {
      return null;
    }

    return this.verify(token);
  }

  private async verify(token: string): Promise<Actor> {
    try {
      const payload = jwt.verify(token, this.jwtSecret, {
        issuer: this.jwtIssuer,
        audience: this.jwtAudience
      }) as LegacyJwtPayload;

      if (!payload.user?.userId || !payload.user.login || payload.user.sId === undefined) {
        throw new AuthenticationError("JWT payload does not contain legacy-compatible user data");
      }

      const userId = String(payload.user.userId);
      const sessionIndex = String(payload.user.sId);

      if (this.sessionValidator) {
        const isValid = await this.sessionValidator.validateSession(token, userId, sessionIndex);
        if (!isValid) {
          throw new AuthenticationError("JWT session is not valid in legacy/core");
        }
      }

      return {
        id: userId,
        userId,
        login: payload.user.login,
        displayName: payload.user.login,
        sessionIndex
      };
    } catch (error) {
      if (error instanceof AuthenticationError) {
        throw error;
      }

      throw new AuthenticationError("Invalid or expired JWT token");
    }
  }
}
