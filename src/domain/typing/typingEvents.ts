import { Actor } from "#shared/types/Actor.js";

export function createTypingEvent(
  actor: Actor,
  conversationId: string,
  type: "typing:start" | "typing:stop"
): Record<string, string> {
  return {
    conversationId,
    userId: actor.userId,
    type
  };
}
