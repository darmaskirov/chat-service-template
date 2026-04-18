import { NotificationAdapter } from "./NotificationAdapter.js";
import { LegacyCoreClient } from "../legacy/LegacyCoreClient.js";

export class LegacyNotificationAdapter implements NotificationAdapter {
  constructor(private readonly legacyCoreClient: LegacyCoreClient) {}

  async publishNewMessage(conversationId: string, messageId: string): Promise<void> {
    await this.legacyCoreClient.publishChatNotification({
      type: "message:new",
      conversationId,
      messageId
    });
  }

  async publishMessageReaction(
    conversationId: string,
    messageId: string,
    reactionId: string
  ): Promise<void> {
    await this.legacyCoreClient.publishChatNotification({
      type: "message:reaction",
      conversationId,
      messageId,
      reactionId
    });
  }
}
