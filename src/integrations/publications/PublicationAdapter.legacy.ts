import { PublicationAdapter, PublicationConversationPolicy, PublicationTransitionContext } from "./PublicationAdapter.js";
import { LegacyCoreClient } from "../legacy/LegacyCoreClient.js";

export class LegacyPublicationAdapter implements PublicationAdapter {
  constructor(private readonly legacyCoreClient: LegacyCoreClient) {}

  async assertCanTransitionConversationToPublication(
    context: PublicationTransitionContext
  ): Promise<void> {
    await this.legacyCoreClient.assertCanTransitionConversationToPublication(
      context.actorId,
      context.conversationId,
      context.publicationId
    );
  }

  async getPublicationConversationPolicy(
    publicationId: string
  ): Promise<PublicationConversationPolicy | null> {
    const policy = await this.legacyCoreClient.getPublicationConversationPolicy(publicationId);
    if (!policy) {
      return null;
    }

    return {
      publicationId: policy.publicationId,
      access: policy.access,
      canRead: policy.canRead,
      canPost: policy.canPost,
      isArchived: policy.isArchived,
      audienceUserIds: policy.audienceUserIds
    };
  }
}
