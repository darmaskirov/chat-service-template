export interface NotificationAdapter {
  publishNewMessage(conversationId: string, messageId: string): Promise<void>;
  publishMessageReaction(conversationId: string, messageId: string, reactionId: string): Promise<void>;
}
