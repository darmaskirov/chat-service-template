import { IdentityAdapter } from "#infra/integrations/auth/IdentityAdapter.js";
import { Actor } from "#shared/types/Actor.js";

export interface RequestLike {
  headers: {
    authorization?: string | string[];
  };
}

export interface GraphQLContext {
  req: RequestLike;
  actor: Actor | null;
  services: GraphQLServiceRegistry;
}

export interface GraphQLServiceRegistry {
  listConversations: { execute(actor: Actor): Promise<unknown> };
  createDirectConversation: { execute(actor: Actor, participantId: string): Promise<unknown> };
  createGroupConversation: { execute(actor: Actor, title: string, memberIds: string[]): Promise<unknown> };
  updateGroupConversation: { execute(actor: Actor, conversationId: string, title: string): Promise<unknown> };
  deleteConversation: { execute(actor: Actor, conversationId: string): Promise<unknown> };
  transitionConversationToPublication: {
    execute(actor: Actor, conversationId: string, publicationId: string): Promise<unknown>;
  };
  leaveGroupConversation: { execute(actor: Actor, conversationId: string): Promise<unknown> };
  removeGroupMember: { execute(actor: Actor, conversationId: string, targetUserId: string): Promise<unknown> };
  listMessages: {
    execute(actor: Actor, conversationId: string, cursor?: string, limit?: number): Promise<unknown>;
  };
  listMessageReactions: { execute(actor: Actor, messageId: string): Promise<unknown> };
  addMessageReaction: { execute(actor: Actor, messageId: string, emoji: string): Promise<unknown> };
  removeMessageReaction: { execute(actor: Actor, messageId: string, emoji: string): Promise<unknown> };
  createMessageAttachmentUpload: {
    execute(
      actor: Actor,
      input: { type: string; fileName: string; mimeType: string; size: number }
    ): Promise<unknown>;
  };
  sendMessage: {
    execute(actor: Actor, input: { conversationId: string; text: string; attachments?: unknown[] }): Promise<unknown>;
  };
  markConversationRead: { execute(actor: Actor, conversationId: string, messageId: string | null): Promise<unknown> };
  conversationService: {
    getConversation(conversationId: string, actor: Actor): Promise<unknown>;
    getConversationMutationView(conversationId: string, actor: Actor): Promise<unknown>;
    assertConversationMember(conversationId: string, actor: Actor): Promise<void>;
  };
}

export class GraphQLContextFactory {
  constructor(
    private readonly identityAdapter: IdentityAdapter,
    private readonly services: GraphQLServiceRegistry
  ) {}

  async create(req: RequestLike): Promise<GraphQLContext> {
    const authHeader = Array.isArray(req.headers.authorization)
      ? req.headers.authorization[0]
      : req.headers.authorization;
    const actor = await this.identityAdapter.resolveActorFromAuthHeader(authHeader);

    return {
      req,
      actor,
      services: this.services
    };
  }
}
