import { ReadState } from "../entities/ReadState.js";

export interface ReadStateRepository {
  find(conversationId: string, userId: string): Promise<ReadState | null>;
  listByConversationId(conversationId: string): Promise<ReadState[]>;
  save(readState: ReadState): Promise<ReadState>;
}
