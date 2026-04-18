import { PublicationAdapter, PublicationConversationPolicy, PublicationTransitionContext } from "./PublicationAdapter.js";

export class PublicationAdapterStub implements PublicationAdapter {
  async assertCanTransitionConversationToPublication(
    _context: PublicationTransitionContext
  ): Promise<void> {
    // TODO: replace with legacy/core publication permission check.
  }

  async getPublicationConversationPolicy(
    publicationId: string
  ): Promise<PublicationConversationPolicy | null> {
    // TODO: replace with legacy/core publication visibility/moderation contract.
    return {
      publicationId,
      access: "members_only",
      canRead: true,
      canPost: true,
      isArchived: false,
      audienceUserIds: []
    };
  }
}
