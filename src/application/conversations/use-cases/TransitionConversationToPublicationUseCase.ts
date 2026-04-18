import { Conversation } from "#domain/conversations/entities/Conversation.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class TransitionConversationToPublicationUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(
    actor: Actor,
    conversationId: string,
    publicationId: string
  ): Promise<Conversation> {
    return this.conversationService.transitionConversationToPublication(
      actor,
      conversationId,
      publicationId
    );
  }
}
