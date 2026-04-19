import { ConversationMember } from "../entities/ConversationMember.js";

export interface ConversationMemberRepository {
  listByConversationId(conversationId: string): Promise<ConversationMember[]>;
  listByConversationIds(conversationIds: string[]): Promise<ConversationMember[]>;
  listByActorId(userId: string): Promise<ConversationMember[]>;
  isMember(conversationId: string, userId: string): Promise<boolean>;
  isActiveMember(conversationId: string, userId: string): Promise<boolean>;
  findMember(conversationId: string, userId: string): Promise<ConversationMember | null>;
  saveMany(members: ConversationMember[]): Promise<void>;
  removeMember(conversationId: string, userId: string): Promise<void>;
  hideConversation(conversationId: string, userId: string, hiddenAt: string): Promise<void>;
  restoreConversation(conversationId: string, userId: string): Promise<void>;
  restoreConversationForUsers(conversationId: string, userIds: string[]): Promise<void>;
  markMessageSent(
    conversationId: string,
    userId: string,
    messageId: string,
    participantIds: string[]
  ): Promise<void>;
  updateLastReadMessageId(
    conversationId: string,
    userId: string,
    lastReadMessageId: string | null
  ): Promise<void>;
}
