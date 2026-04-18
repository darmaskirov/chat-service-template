export type ConversationMemberRole = "owner" | "member";

export class ConversationMember {
  constructor(
    public readonly id: string,
    public readonly conversationId: string,
    public readonly userId: string,
    public readonly role: ConversationMemberRole,
    public readonly joinedAt: string,
    public lastReadMessageId?: string,
    public hiddenAt?: string
  ) {}
}
