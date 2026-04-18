import { MessageHistoryPage } from "#domain/messages/contracts/MessageDtos.js";
import { MessageService } from "#domain/messages/services/MessageService.js";
import { Actor } from "#shared/types/Actor.js";

export class ListMessagesUseCase {
  constructor(private readonly messageService: MessageService) {}

  async execute(
    actor: Actor,
    conversationId: string,
    cursor?: string,
    limit?: number
  ): Promise<MessageHistoryPage> {
    return this.messageService.listMessages(actor, conversationId, cursor, limit);
  }
}
