import { ConversationRoomRegistry } from "./ConversationRoomRegistry.js";
import { EventSerializer } from "./EventSerializer.js";
import { RedisRoomEventBridge } from "./RedisRoomEventBridge.js";

import { Logger } from "#infra/logger/Logger.js";

export class ChatEventBroadcaster {
  private readonly logger = new Logger("ChatEventBroadcaster");

  constructor(
    private readonly roomRegistry: ConversationRoomRegistry,
    private readonly serializer: EventSerializer,
    private readonly distributedRoomEvents?: RedisRoomEventBridge
  ) {}

  async broadcastConversationEvent<TPayload>(
    conversationId: string,
    eventType: string,
    payload: TPayload
  ): Promise<void> {
    this.roomRegistry.broadcast(
      conversationId,
      this.serializer.serialize(eventType, payload)
    );

    try {
      await this.distributedRoomEvents?.publish({
        conversationId,
        type: eventType,
        payload
      });
    } catch (error) {
      this.logger.warn("Distributed room event publish failed", {
        eventType,
        conversationId,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }
}
