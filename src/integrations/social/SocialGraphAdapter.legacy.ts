import { SocialGraphAdapter } from "./SocialGraphAdapter.js";
import { LegacyCoreClient } from "../legacy/LegacyCoreClient.js";

import { SocialAccessDeniedError } from "#shared/errors/SocialAccessDeniedError.js";

export class LegacySocialGraphAdapter implements SocialGraphAdapter {
  constructor(private readonly legacyCoreClient: LegacyCoreClient) {}

  async assertCanOpenDirectConversation(actorId: string, otherActorId: string): Promise<void> {
    const decision = await this.legacyCoreClient.getDirectMessageAccess(actorId, otherActorId);
    if (!decision.allowed) {
      throw new SocialAccessDeniedError(
        decision.reason ?? "Direct conversation is blocked by social/privacy rules"
      );
    }
  }

  async assertCanSendMessage(actorId: string, conversationMemberIds: string[]): Promise<void> {
    const decision = await this.legacyCoreClient.getMessageAccess(actorId, conversationMemberIds);
    if (!decision.allowed) {
      throw new SocialAccessDeniedError(
        decision.reason ?? "Message sending is blocked by social/privacy rules"
      );
    }
  }
}
