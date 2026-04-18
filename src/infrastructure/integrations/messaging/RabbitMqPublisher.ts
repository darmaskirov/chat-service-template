export interface RabbitMqPublisher {
  publish(eventName: string, payload: unknown): Promise<void>;
  shutdown?(): Promise<void>;
}
