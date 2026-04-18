import { Conversation } from "#domain/conversations/entities/Conversation.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class UpdateGroupConversationUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(actor: Actor, conversationId: string, title: string): Promise<Conversation> {
    return this.conversationService.updateGroupConversation(actor, conversationId, title);
  }
}
