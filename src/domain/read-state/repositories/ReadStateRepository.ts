import { ReadState } from "../entities/ReadState.js";

import { TransactionContext } from "#shared/persistence/TransactionContext.js";

export interface ReadStateRepository {
  find(conversationId: string, userId: string): Promise<ReadState | null>;
  listByConversationId(conversationId: string): Promise<ReadState[]>;
  save(readState: ReadState, context?: TransactionContext): Promise<ReadState>;
}
