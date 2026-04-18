import { DeleteConversationResult } from "#domain/conversations/contracts/ConversationDtos.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class DeleteConversationUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(actor: Actor, conversationId: string): Promise<DeleteConversationResult> {
    return this.conversationService.deleteConversation(actor, conversationId);
  }
}
