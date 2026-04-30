import { NotificationAdapter } from "./NotificationAdapter.js";

export class NotificationAdapterStub implements NotificationAdapter {
  async publishNewMessage(): Promise<void> {
    // TODO: Publish notification job once notifications microservice contract is ready.
  }

  async publishMessageReaction(): Promise<void> {
    // TODO: Publish reaction notification job once notifications microservice contract is ready.
  }
}
