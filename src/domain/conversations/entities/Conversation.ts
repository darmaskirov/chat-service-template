export type ConversationKind = "private" | "group";
export type ConversationSourceType = "native" | "publication";

export interface ConversationSource {
  type: ConversationSourceType;
  sourceId?: string;
  transitionedAt?: string;
  transitionedBy?: string;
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
