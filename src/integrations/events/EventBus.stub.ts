import { DomainEvent, EventBus, EventHandler } from "./EventBus.js";

export class InMemoryEventBusStub implements EventBus {
  private readonly handlers = new Map<string, EventHandler[]>();

  async publish<TPayload>(event: DomainEvent<TPayload>): Promise<void> {
    const handlers = this.handlers.get(event.name) ?? [];
    await Promise.all(handlers.map((handler) => Promise.resolve(handler(event))));
  }

  subscribe<TPayload>(eventName: string, handler: EventHandler<TPayload>): void {
    const handlers = this.handlers.get(eventName) ?? [];
    handlers.push(handler as EventHandler);
    this.handlers.set(eventName, handlers);
  }
}
