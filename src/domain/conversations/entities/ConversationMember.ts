export type ConversationMemberRole = "owner" | "member";

export interface ConversationMember {
  id: string;
  conversationId: string;
  userId: string;
  role: ConversationMemberRole;
  joinedAt: string;
  lastReadMessageId?: string;
  hiddenAt?: string;
}
