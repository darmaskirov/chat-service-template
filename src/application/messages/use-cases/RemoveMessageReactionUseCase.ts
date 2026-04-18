import { ReactionService } from "#domain/messages/services/ReactionService.js";
import { Actor } from "#shared/types/Actor.js";

export class RemoveMessageReactionUseCase {
  constructor(private readonly reactionService: ReactionService) {}

  async execute(actor: Actor, messageId: string, emoji: string) {
    return this.reactionService.removeReaction(actor, messageId, emoji);
  }
}
