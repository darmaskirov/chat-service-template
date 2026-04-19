import { EventBus } from "#domain/ports/EventBus.js";
import { RabbitMqPublisher } from "#integrations/messaging/RabbitMqPublisher.js";
import { GrpcBridge } from "#integrations/rpc/GrpcBridge.js";

export class ExternalEventDeliverySubscriber {
  private static readonly DELIVERED_EVENT_NAMES = [
    "chat.message.created",
    "chat.message.reaction.created",
    "chat.message.reaction.removed",
    "chat.read_state.updated"
  ] as const;

  constructor(
    private readonly eventBus: EventBus,
    private readonly rabbitMqPublisher: RabbitMqPublisher,
    private readonly grpcBridge: GrpcBridge
  ) {}

  start(): void {
    for (const eventName of ExternalEventDeliverySubscriber.DELIVERED_EVENT_NAMES) {
      this.eventBus.subscribe(eventName, async (event) => {
        await this.rabbitMqPublisher.publish(event.name, event.payload);
        await this.grpcBridge.notify(event.name, event.payload);
      });
    }
  }
}
