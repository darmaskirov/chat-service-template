export interface SocialGraphAdapter {
  assertCanOpenDirectConversation(actorId: string, otherActorId: string): Promise<void>;
  assertCanSendMessage(actorId: string, conversationMemberIds: string[]): Promise<void>;
}
