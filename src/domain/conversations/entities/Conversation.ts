export type ConversationKind = "private" | "group";
export type ConversationSourceType = "native";

export interface ConversationSource {
  type: ConversationSourceType;
}

export interface Conversation {
  id: string;
  type: ConversationKind;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  lastMessageAt?: string;
  title?: string;
  source: ConversationSource;
}
