import { SocialGraphAdapter } from "./SocialGraphAdapter.js";

export class SocialGraphAdapterStub implements SocialGraphAdapter {
  async assertCanOpenDirectConversation(): Promise<void> {
    // TODO: Check blocks/privacy rules in legacy social graph before creating DM.
  }

  async assertCanSendMessage(): Promise<void> {
    // TODO: Check sender is not blocked and conversation still satisfies privacy constraints.
  }
}
