export interface GrpcBridge {
  notify(eventName: string, payload: unknown): Promise<void>;
  shutdown?(): Promise<void>;
}
