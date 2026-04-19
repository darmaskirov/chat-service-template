import { Message } from "../entities/Message.js";

export interface MessageRepository {
  listByConversationId(
    conversationId: string,
    cursor?: string,
    limit?: number
  ): Promise<{ items: Message[]; nextCursor: string | null }>;
  findById(messageId: string): Promise<Message | null>;
  existsInConversation(messageId: string, conversationId: string): Promise<boolean>;
  save(message: Message): Promise<Message>;
  countUnreadAfter(
    conversationId: string,
    lastReadMessageId: string | null,
    userId: string
  ): Promise<number>;
  countUnreadByConversationIds(
    conversationIds: string[],
    userId: string,
    lastReadMessageIdsByConversationId: Record<string, string | null | undefined>
  ): Promise<Map<string, number>>;
}
