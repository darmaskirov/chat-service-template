import { Conversation } from "#domain/conversations/entities/Conversation.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class CreateDirectConversationUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(actor: Actor, participantId: string): Promise<Conversation> {
    return this.conversationService.createDirectConversation(actor, participantId);
  }
}
