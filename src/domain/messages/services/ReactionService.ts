import { ConversationService } from "../../conversations/services/ConversationService.js";
import { MessageReaction } from "../entities/MessageReaction.js";
import { MessageReactionRepository } from "../repositories/MessageReactionRepository.js";
import { MessageRepository } from "../repositories/MessageRepository.js";

import { EventBus } from "#integrations/events/EventBus.js";
import { NotificationAdapter } from "#integrations/notifications/NotificationAdapter.js";
import { NotFoundError } from "#shared/errors/NotFoundError.js";
import { ValidationError } from "#shared/errors/ValidationError.js";
import { Actor } from "#shared/types/Actor.js";
import { nowIso } from "#shared/utils/date.js";
import { createId } from "#shared/utils/id.js";

export class ReactionService {
  constructor(
    private readonly messageRepository: MessageRepository,
    private readonly reactionRepository: MessageReactionRepository,
    private readonly conversationService: ConversationService,
    private readonly notificationAdapter: NotificationAdapter,
    private readonly eventBus: EventBus
  ) {}

  async listByMessage(actor: Actor, messageId: string): Promise<MessageReaction[]> {
    const message = await this.requireMessage(messageId);
    await this.conversationService.assertConversationReadable(message.conversationId, actor);
    return this.reactionRepository.listByMessageId(messageId);
  }

  async addReaction(actor: Actor, messageId: string, emoji: string): Promise<MessageReaction> {
    const normalizedEmoji = emoji.trim();
    if (!normalizedEmoji) {
      throw new ValidationError("emoji is required");
    }

    const message = await this.requireMessage(messageId);
    await this.conversationService.assertConversationWritable(message.conversationId, actor);

    const existing = await this.reactionRepository.findByMessageActorAndEmoji(
      messageId,
      actor.userId,
      normalizedEmoji
    );
    if (existing) {
      return existing;
    }

    const reaction = new MessageReaction(
      createId("reaction"),
      messageId,
      actor.userId,
      normalizedEmoji,
      nowIso()
    );
    await this.reactionRepository.save(reaction);
    await this.notificationAdapter.publishMessageReaction(
      message.conversationId,
      message.id,
      reaction.id
    );
    await this.eventBus.publish({
      name: "chat.message.reaction.created",
      payload: {
        conversationId: message.conversationId,
        messageId: message.id,
        reaction: {
          id: reaction.id,
          actorId: reaction.actorId,
          emoji: reaction.emoji,
          createdAt: reaction.createdAt
        }
      }
    });

    return reaction;
  }

  async removeReaction(actor: Actor, messageId: string, emoji: string): Promise<boolean> {
    const normalizedEmoji = emoji.trim();
    if (!normalizedEmoji) {
      throw new ValidationError("emoji is required");
    }

    const message = await this.requireMessage(messageId);
    await this.conversationService.assertConversationWritable(message.conversationId, actor);

    const existing = await this.reactionRepository.findByMessageActorAndEmoji(
      messageId,
      actor.userId,
      normalizedEmoji
    );
    if (!existing) {
      return false;
    }

    await this.reactionRepository.delete(existing.id);
    await this.eventBus.publish({
      name: "chat.message.reaction.removed",
      payload: {
        conversationId: message.conversationId,
        messageId: message.id,
        reactionId: existing.id,
        actorId: actor.userId,
        emoji: normalizedEmoji
      }
    });

    return true;
  }

  private async requireMessage(messageId: string) {
    const message = await this.messageRepository.findById(messageId);
    if (!message) {
      throw new NotFoundError(`message not found: ${messageId}`);
    }

    return message;
  }
}
