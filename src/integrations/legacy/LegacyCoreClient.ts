import { UpstreamUnavailableError } from "#shared/errors/UpstreamUnavailableError.js";

export interface LegacyCompactUserProfile {
  userId: string;
  login: string;
  displayName: string;
  avatarUrl?: string | null;
}

export interface LegacySocialDecision {
  allowed: boolean;
  reason?: string;
  code?: string;
}

export interface LegacyResolvedMediaAttachment {
  id: string;
  type: string;
  url?: string;
  mimeType?: string;
  fileName?: string;
  size?: number;
  thumbnailUrl?: string;
}

export interface LegacyMediaUploadTicket {
  attachment: LegacyResolvedMediaAttachment;
  uploadUrl: string;
  uploadMethod: "PUT" | "POST";
  uploadHeaders?: Record<string, string>;
  expiresAt?: string;
}

export interface LegacyPublicationConversationPolicy {
  publicationId: string;
  access: "members_only" | "publication_audience" | "public_read" | "disabled";
  canRead: boolean;
  canPost: boolean;
  isArchived?: boolean;
  audienceUserIds?: string[];
}

export interface LegacyCoreClientConfig {
  baseUrl?: string;
  authToken?: string;
  timeoutMs: number;
  strictSocialChecks: boolean;
  strictProfileLookup: boolean;
  strictMediaLookup: boolean;
  strictSessionValidation: boolean;
}

export class LegacyCoreClient {
  constructor(private readonly config: LegacyCoreClientConfig) {}

  async getCompactProfiles(userIds: string[]): Promise<LegacyCompactUserProfile[]> {
    if (!this.config.baseUrl) {
      return userIds.map((userId) => ({
        userId,
        login: `user_${userId}`,
        displayName: `User ${userId}`,
        avatarUrl: null
      }));
    }

    try {
      const response = await this.request("/internal/chat/users/profiles/compact", {
        method: "POST",
        body: JSON.stringify({ userIds })
      });

      const payload = (await response.json()) as { profiles?: LegacyCompactUserProfile[] };
      return payload.profiles ?? [];
    } catch (error) {
      if (!this.config.strictProfileLookup) {
        return userIds.map((userId) => ({
          userId,
          login: `user_${userId}`,
          displayName: `User ${userId}`,
          avatarUrl: null
        }));
      }

      throw error;
    }
  }

  async getDirectMessageAccess(actorId: string, targetUserId: string): Promise<LegacySocialDecision> {
    return this.getSocialDecision("/internal/chat/social/direct-access", {
      actorId,
      targetUserId
    });
  }

  async getMessageAccess(
    actorId: string,
    conversationMemberIds: string[]
  ): Promise<LegacySocialDecision> {
    return this.getSocialDecision("/internal/chat/social/message-access", {
      actorId,
      conversationMemberIds
    });
  }

  async resolveMediaAttachments(
    actorId: string,
    attachments: LegacyResolvedMediaAttachment[]
  ): Promise<LegacyResolvedMediaAttachment[]> {
    if (!attachments.length) {
      return [];
    }

    if (!this.config.baseUrl) {
      return attachments.map((attachment) => ({
        id: attachment.id,
        type: attachment.type,
        url: attachment.url ?? `https://media.local/${attachment.id}`,
        mimeType: attachment.mimeType,
        fileName: attachment.fileName,
        size: attachment.size,
        thumbnailUrl: attachment.thumbnailUrl
      }));
    }

    try {
      const response = await this.request("/internal/chat/media/attachments/resolve", {
        method: "POST",
        body: JSON.stringify({ actorId, attachments })
      });
      const payload = (await response.json()) as {
        attachments?: LegacyResolvedMediaAttachment[];
      };
      return payload.attachments ?? [];
    } catch (error) {
      if (!this.config.strictMediaLookup) {
        return attachments.map((attachment) => ({
          id: attachment.id,
          type: attachment.type,
          url: attachment.url ?? `https://media.local/${attachment.id}`,
          mimeType: attachment.mimeType,
          fileName: attachment.fileName,
          size: attachment.size,
          thumbnailUrl: attachment.thumbnailUrl
        }));
      }

      throw error;
    }
  }

  async createMediaUploadTicket(
    actorId: string,
    input: {
      type: string;
      fileName: string;
      mimeType: string;
      size: number;
    }
  ): Promise<LegacyMediaUploadTicket> {
    if (!this.config.baseUrl) {
      const attachmentId = `upload_${actorId}_${Date.now()}`;
      return {
        attachment: {
          id: attachmentId,
          type: input.type,
          url: `https://media.local/${attachmentId}`,
          mimeType: input.mimeType,
          fileName: input.fileName,
          size: input.size
        },
        uploadUrl: `https://uploads.local/${attachmentId}`,
        uploadMethod: "PUT",
        uploadHeaders: {
          "content-type": input.mimeType
        },
        expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString()
      };
    }

    const response = await this.request("/internal/chat/media/uploads/create", {
      method: "POST",
      body: JSON.stringify({
        actorId,
        ...input
      })
    });
    return response.json() as Promise<LegacyMediaUploadTicket>;
  }

  async assertCanTransitionConversationToPublication(
    actorId: string,
    conversationId: string,
    publicationId: string
  ): Promise<void> {
    if (!this.config.baseUrl) {
      return;
    }

    await this.request("/internal/chat/publications/transition-access", {
      method: "POST",
      body: JSON.stringify({
        actorId,
        conversationId,
        publicationId
      })
    });
  }

  async getPublicationConversationPolicy(
    publicationId: string
  ): Promise<LegacyPublicationConversationPolicy | null> {
    if (!this.config.baseUrl) {
      return {
        publicationId,
        access: "members_only",
        canRead: true,
        canPost: true,
        isArchived: false,
        audienceUserIds: []
      };
    }

    const response = await this.request("/internal/chat/publications/policy", {
      method: "POST",
      body: JSON.stringify({ publicationId })
    });
    const payload = (await response.json()) as {
      policy?: LegacyPublicationConversationPolicy | null;
    };

    return payload.policy ?? null;
  }

  async validateSession(token: string, userId: string, sessionIndex: string): Promise<boolean> {
    if (!this.config.baseUrl) {
      return !this.config.strictSessionValidation;
    }

    try {
      const response = await this.request("/internal/chat/auth/validate-session", {
        method: "POST",
        body: JSON.stringify({
          token,
          userId,
          sessionIndex
        })
      });
      const payload = (await response.json()) as {
        valid?: boolean;
      };

      return Boolean(payload.valid);
    } catch (error) {
      if (!this.config.strictSessionValidation) {
        return false;
      }

      throw error;
    }
  }

  async publishChatNotification(event: {
    type: "message:new" | "message:reaction";
    conversationId: string;
    messageId: string;
    reactionId?: string;
  }): Promise<void> {
    if (!this.config.baseUrl) {
      return;
    }

    await this.request("/internal/chat/notifications/publish", {
      method: "POST",
      body: JSON.stringify(event)
    });
  }

  private async getSocialDecision(path: string, body: unknown): Promise<LegacySocialDecision> {
    if (!this.config.baseUrl) {
      return { allowed: true };
    }

    try {
      const response = await this.request(path, {
        method: "POST",
        body: JSON.stringify(body)
      });
      const payload = (await response.json()) as LegacySocialDecision;
      return {
        allowed: Boolean(payload.allowed),
        reason: payload.reason,
        code: payload.code
      };
    } catch (error) {
      if (!this.config.strictSocialChecks) {
        return { allowed: true };
      }

      throw error;
    }
  }

  private async request(path: string, init: globalThis.RequestInit): Promise<Response> {
    if (!this.config.baseUrl) {
      throw new UpstreamUnavailableError("Legacy core base URL is not configured");
    }

    let response: Response;
    try {
      response = await fetch(`${this.config.baseUrl}${path}`, {
        ...init,
        headers: {
          "content-type": "application/json",
          ...(this.config.authToken ? { authorization: `Bearer ${this.config.authToken}` } : {}),
          ...(init.headers ?? {})
        },
        signal: AbortSignal.timeout(this.config.timeoutMs)
      });
    } catch {
      throw new UpstreamUnavailableError("Legacy core request failed");
    }

    if (!response.ok) {
      throw new UpstreamUnavailableError(
        `Legacy core request failed with status ${response.status}`
      );
    }

    return response;
  }
}
