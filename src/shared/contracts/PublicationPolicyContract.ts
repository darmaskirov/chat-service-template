import { PublicationConversationAccess } from "#infra/integrations/publications/PublicationAdapter.js";

export type PublicationAccessOperation = "read" | "post";

export interface PublicationPolicyRuntimeRule {
  operation: PublicationAccessOperation;
  requiresMembership: boolean;
  allowsPublicRead: boolean;
  allowsAudienceExpansion: boolean;
  deniesWhenArchived: boolean;
}

export interface PublicationPolicyContractDefinition {
  accessModes: PublicationConversationAccess[];
  runtimeRules: Record<PublicationAccessOperation, PublicationPolicyRuntimeRule>;
}

// Exact contract for the current stage:
// - members_only keeps chat-local membership as the only runtime audience
// - publication_audience may grant read access beyond local membership
// - public_read may grant read access to any actor
// - write access still requires chat membership in this stage
export const publicationPolicyContract: PublicationPolicyContractDefinition = {
  accessModes: ["members_only", "publication_audience", "public_read", "disabled"],
  runtimeRules: {
    read: {
      operation: "read",
      requiresMembership: false,
      allowsPublicRead: true,
      allowsAudienceExpansion: true,
      deniesWhenArchived: true
    },
    post: {
      operation: "post",
      requiresMembership: true,
      allowsPublicRead: false,
      allowsAudienceExpansion: false,
      deniesWhenArchived: true
    }
  }
};
