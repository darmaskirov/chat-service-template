import { Conversation } from "../entities/Conversation.js";

import { TransactionContext } from "#shared/persistence/TransactionContext.js";

export interface ConversationRepository {
  findById(id: string): Promise<Conversation | null>;
  listByIds(ids: string[]): Promise<Conversation[]>;
  listPublicationBound(): Promise<Conversation[]>;
  findDirectByMemberIds(memberIds: string[]): Promise<Conversation | null>;
  save(conversation: Conversation, context?: TransactionContext): Promise<Conversation>;
}
