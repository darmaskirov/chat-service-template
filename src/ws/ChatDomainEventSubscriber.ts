import { EventBus } from "#domain/ports/EventBus.js";

import { ChatEventBroadcaster } from "./ChatEventBroadcaster.js";

interface MessageCreatedPayload {
  conversationId: string;
  message: unknown;
}

interface ReadStateUpdatedPayload {
  conversationId: string;
  userId: string;
  lastReadMessageId: string | null;
  updatedAt?: string;
}

export class ChatDomainEventSubscriber {
  constructor(
    private readonly eventBus: EventBus,
    private readonly broadcaster: ChatEventBroadcaster
  ) {}

  start(): void {
    this.eventBus.subscribe<MessageCreatedPayload>("chat.message.created", (event) => {
      void this.broadcaster.broadcastConversationEvent(
        event.payload.conversationId,
        "message:new",
        event.payload
      );
    });

    this.eventBus.subscribe<ReadStateUpdatedPayload>("chat.read_state.updated", (event) => {
      void this.broadcaster.broadcastConversationEvent(
        event.payload.conversationId,
        "conversation:read",
        event.payload
      );
    });
  }
}
