import { Conversation } from "../entities/Conversation.js";

export interface ConversationRepository {
  findById(id: string): Promise<Conversation | null>;
  listByIds(ids: string[]): Promise<Conversation[]>;
  listPublicationBound(): Promise<Conversation[]>;
  findDirectByMemberIds(memberIds: string[]): Promise<Conversation | null>;
  save(conversation: Conversation): Promise<Conversation>;
}
