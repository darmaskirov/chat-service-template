import { IdentityAdapter } from "#integrations/auth/IdentityAdapter.js";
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
  conversationService: {
    listForActor(actor: Actor): Promise<unknown>;
    createDirectConversation(actor: Actor, participantId: string): Promise<unknown>;
    createGroupConversation(actor: Actor, title: string, memberIds: string[]): Promise<unknown>;
    updateGroupConversation(actor: Actor, conversationId: string, title: string): Promise<unknown>;
    deleteConversation(actor: Actor, conversationId: string): Promise<unknown>;
    transitionConversationToPublication(
      actor: Actor,
      conversationId: string,
      publicationId: string
    ): Promise<unknown>;
    leaveGroupConversation(actor: Actor, conversationId: string): Promise<unknown>;
    removeGroupMember(actor: Actor, conversationId: string, targetUserId: string): Promise<unknown>;
    getConversation(conversationId: string, actor: Actor): Promise<unknown>;
    getConversationMutationView(conversationId: string, actor: Actor): Promise<unknown>;
    assertConversationMember(conversationId: string, actor: Actor): Promise<void>;
  };
  messageService: {
    listMessages(actor: Actor, conversationId: string, cursor?: string, limit?: number): Promise<unknown>;
    sendMessage(
      actor: Actor,
      input: { conversationId: string; text: string; attachments?: unknown[] }
    ): Promise<unknown>;
  };
  reactionService: {
    listByMessage(actor: Actor, messageId: string): Promise<unknown>;
    addReaction(actor: Actor, messageId: string, emoji: string): Promise<unknown>;
    removeReaction(actor: Actor, messageId: string, emoji: string): Promise<unknown>;
  };
  createMessageAttachmentUpload: {
    createUploadTicket(
      actor: Actor,
      input: { type: string; fileName: string; mimeType: string; size: number }
    ): Promise<unknown>;
  };
  readStateService: {
    markConversationRead(
      actor: Actor,
      conversationId: string,
      messageId: string | null
    ): Promise<unknown>;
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
