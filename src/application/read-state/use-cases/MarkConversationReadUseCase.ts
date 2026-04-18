import { ReadState } from "#domain/read-state/entities/ReadState.js";
import { ReadStateService } from "#domain/read-state/services/ReadStateService.js";
import { Actor } from "#shared/types/Actor.js";

export class MarkConversationReadUseCase {
  constructor(private readonly readStateService: ReadStateService) {}

  async execute(actor: Actor, conversationId: string, messageId: string | null): Promise<ReadState> {
    return this.readStateService.markConversationRead(actor, conversationId, messageId);
  }
}
