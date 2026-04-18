import { ReactionService } from "#domain/messages/services/ReactionService.js";
import { Actor } from "#shared/types/Actor.js";

export class ListMessageReactionsUseCase {
  constructor(private readonly reactionService: ReactionService) {}

  async execute(actor: Actor, messageId: string) {
    return this.reactionService.listByMessage(actor, messageId);
  }
}
