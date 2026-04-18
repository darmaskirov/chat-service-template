import { Conversation } from "#domain/conversations/entities/Conversation.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class CreateGroupConversationUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(actor: Actor, title: string, memberIds: string[]): Promise<Conversation> {
    return this.conversationService.createGroupConversation(actor, title, memberIds);
  }
}
