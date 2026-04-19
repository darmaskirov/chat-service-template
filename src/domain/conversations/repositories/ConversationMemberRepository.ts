import { ConversationMember } from "../entities/ConversationMember.js";

import { TransactionContext } from "#shared/persistence/TransactionContext.js";

export interface ConversationMemberRepository {
  listByConversationId(conversationId: string): Promise<ConversationMember[]>;
  listByConversationIds(conversationIds: string[]): Promise<ConversationMember[]>;
  listByActorId(userId: string): Promise<ConversationMember[]>;
  findDirectConversationIdByMemberIds(memberIds: string[]): Promise<string | null>;
  isMember(conversationId: string, userId: string): Promise<boolean>;
  isActiveMember(conversationId: string, userId: string): Promise<boolean>;
  findMember(conversationId: string, userId: string): Promise<ConversationMember | null>;
  saveMany(members: ConversationMember[], context?: TransactionContext): Promise<void>;
  removeMember(conversationId: string, userId: string, context?: TransactionContext): Promise<void>;
  hideConversation(
    conversationId: string,
    userId: string,
    hiddenAt: string,
    context?: TransactionContext
  ): Promise<void>;
  restoreConversation(conversationId: string, userId: string, context?: TransactionContext): Promise<void>;
  restoreConversationForUsers(
    conversationId: string,
    userIds: string[],
    context?: TransactionContext
  ): Promise<void>;
  markMessageSent(
    conversationId: string,
    userId: string,
    messageId: string,
    participantIds: string[],
    context?: TransactionContext
  ): Promise<void>;
  updateLastReadMessageId(
    conversationId: string,
    userId: string,
    lastReadMessageId: string | null,
    context?: TransactionContext
  ): Promise<void>;
}
