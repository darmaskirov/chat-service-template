import { SocialGraphAdapter } from "./SocialGraphAdapter.js";

export class SocialGraphAdapterStub implements SocialGraphAdapter {
  async assertCanOpenDirectConversation(): Promise<void> {
    // TODO: Add domain-specific access rules before creating a direct conversation.
  }

  async assertCanSendMessage(): Promise<void> {
    // TODO: Add domain-specific message permission rules.
  }
}
