import { Actor } from "#shared/types/Actor.js";

export class TypingService {
  start(actor: Actor, conversationId: string): Record<string, string> {
    return {
      conversationId,
      userId: actor.userId,
      type: "typing:start"
    };
  }

  stop(actor: Actor, conversationId: string): Record<string, string> {
    return {
      conversationId,
      userId: actor.userId,
      type: "typing:stop"
    };
  }
}
