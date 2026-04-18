import { MessageReaction } from "../entities/MessageReaction.js";

export interface MessageReactionRepository {
  listByMessageId(messageId: string): Promise<MessageReaction[]>;
  findByMessageActorAndEmoji(messageId: string, actorId: string, emoji: string): Promise<MessageReaction | null>;
  save(reaction: MessageReaction): Promise<MessageReaction>;
  delete(reactionId: string): Promise<void>;
}
