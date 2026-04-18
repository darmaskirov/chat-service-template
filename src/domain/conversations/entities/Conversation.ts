export type ConversationKind = "private" | "group";
export type ConversationSourceType = "native" | "publication";

export interface ConversationSource {
  type: ConversationSourceType;
  sourceId?: string;
  transitionedAt?: string;
  transitionedBy?: string;
}

export class Conversation {
  constructor(
    public readonly id: string,
    public readonly type: ConversationKind,
    public readonly createdBy: string,
    public readonly createdAt: string,
    public updatedAt: string,
    public lastMessageAt?: string,
    public title?: string,
    public source: ConversationSource = { type: "native" }
  ) {}
}
