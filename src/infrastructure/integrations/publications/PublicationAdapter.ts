export interface PublicationTransitionContext {
  actorId: string;
  conversationId: string;
  publicationId: string;
}

export type PublicationConversationAccess =
  | "members_only"
  | "publication_audience"
  | "public_read"
  | "disabled";

export interface PublicationConversationPolicy {
  publicationId: string;
  access: PublicationConversationAccess;
  canRead: boolean;
  canPost: boolean;
  isArchived?: boolean;
  audienceUserIds?: string[];
}

export interface PublicationAdapter {
  assertCanTransitionConversationToPublication(
    context: PublicationTransitionContext
  ): Promise<void>;

  getPublicationConversationPolicy(
    publicationId: string
  ): Promise<PublicationConversationPolicy | null>;
}
