import { ConversationRoomRegistry } from "./ConversationRoomRegistry.js";
import { DistributedRoomEvent } from "./DistributedRoomEvents.js";
import { EventSerializer } from "./EventSerializer.js";

import { Logger } from "#infra/logger/Logger.js";
import { RedisPubSubClient } from "#infra/redis/RedisPubSubClient.js";

export class RedisRoomEventBridge {
  private readonly logger = new Logger("RedisRoomEventBridge");
  private readonly channelName: string;

  constructor(
    private readonly redisClient: RedisPubSubClient,
    private readonly instanceId: string,
    private readonly channelPrefix: string,
    private readonly roomRegistry: ConversationRoomRegistry,
    private readonly serializer: EventSerializer
  ) {
    this.channelName = `${this.channelPrefix}:ws:room-events`;
  }

  async start(): Promise<void> {
    await this.redisClient.subscribe(this.channelName, async (rawMessage) => {
      try {
        const event = JSON.parse(rawMessage) as DistributedRoomEvent;
        if (event.originInstanceId === this.instanceId) {
          return;
        }

        this.roomRegistry.broadcast(
          event.conversationId,
          this.serializer.serialize(event.type, event.payload)
        );
      } catch (error) {
        this.logger.warn("Failed to handle distributed room event", {
          message: error instanceof Error ? error.message : String(error)
        });
      }
    });
  }

  async publish<TPayload>(event: Omit<DistributedRoomEvent<TPayload>, "originInstanceId">): Promise<void> {
    if (!this.redisClient.isEnabled()) {
      return;
    }

    await this.redisClient.publish(
      this.channelName,
      JSON.stringify({
        originInstanceId: this.instanceId,
        ...event
      } satisfies DistributedRoomEvent<TPayload>)
    );
  }
}
