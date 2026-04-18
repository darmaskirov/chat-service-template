import { MessageRepository } from "../../messages/repositories/MessageRepository.js";
import { ReadStateRepository } from "../../read-state/repositories/ReadStateRepository.js";
import { Conversation } from "../entities/Conversation.js";
import { ConversationMember } from "../entities/ConversationMember.js";
import { ConversationMemberRepository } from "../repositories/ConversationMemberRepository.js";
import { ConversationRepository } from "../repositories/ConversationRepository.js";

import {
  ConversationSummary,
  DeleteConversationResult,
  GroupMembershipMutationResult
} from "#domain/conversations/contracts/ConversationDtos.js";
import { PublicationAdapter } from "#integrations/publications/PublicationAdapter.js";
import { SocialGraphAdapter } from "#integrations/social/SocialGraphAdapter.js";
import { UserProfileAdapter } from "#integrations/users/UserProfileAdapter.js";
import {
  publicationPolicyContract
} from "#shared/contracts/PublicationPolicyContract.js";
import { AuthorizationError } from "#shared/errors/AuthorizationError.js";
import { NotFoundError } from "#shared/errors/NotFoundError.js";
import { ValidationError } from "#shared/errors/ValidationError.js";
import { Actor } from "#shared/types/Actor.js";
import { nowIso } from "#shared/utils/date.js";
import { createId } from "#shared/utils/id.js";

export class ConversationService {
  constructor(
    private readonly conversationRepository: ConversationRepository,
    private readonly memberRepository: ConversationMemberRepository,
    private readonly readStateRepository: ReadStateRepository,
    private readonly messageRepository: MessageRepository,
    private readonly socialGraphAdapter: SocialGraphAdapter,
    private readonly userProfileAdapter: UserProfileAdapter,
    private readonly publicationAdapter: PublicationAdapter
  ) {}

  async listForActor(actor: Actor): Promise<ConversationSummary[]> {
    const memberships = await this.memberRepository.listByActorId(actor.userId);
    const visibleMemberships = memberships.filter((membership) => !membership.hiddenAt);
    const membershipConversations = await this.conversationRepository.listByIds(
      visibleMemberships.map((membership) => membership.conversationId)
    );
    const publicationConversations = await this.conversationRepository.listPublicationBound();
    const conversations = this.dedupeConversations([
      ...membershipConversations,
      ...publicationConversations
    ]);
    const readableConversations = (
      await Promise.all(
        conversations.map(async (conversation) => {
          try {
            await this.assertConversationReadable(conversation, actor);
            return conversation;
          } catch {
            return null;
          }
        })
      )
    ).filter((conversation): conversation is Conversation => Boolean(conversation));

    const summaries = await Promise.all(
      readableConversations.map(async (conversation) => this.buildSummary(conversation, actor))
    );

    return summaries.sort((left, right) => {
      const leftSort = left.lastMessageAt ?? left.updatedAt;
      const rightSort = right.lastMessageAt ?? right.updatedAt;
      return rightSort.localeCompare(leftSort);
    });
  }

  async getConversation(conversationId: string, actor: Actor): Promise<ConversationSummary | null> {
    const conversation = await this.conversationRepository.findById(conversationId);
    if (!conversation) {
      return null;
    }

    await this.assertConversationReadable(conversation, actor);
    return this.buildSummary(conversation, actor);
  }

  async getConversationMutationView(
    conversationId: string,
    actor: Actor
  ): Promise<ConversationSummary | null> {
    await this.assertConversationMember(conversationId, actor);

    const conversation = await this.conversationRepository.findById(conversationId);
    if (!conversation) {
      return null;
    }

    return this.buildSummary(conversation, actor);
  }

  async createDirectConversation(actor: Actor, participantId: string): Promise<Conversation> {
    if (!participantId || participantId === actor.userId) {
      throw new ValidationError("participantId must be another actor");
    }

    await this.socialGraphAdapter.assertCanOpenDirectConversation(actor.userId, participantId);

    const existing = await this.conversationRepository.findDirectByMemberIds([actor.userId, participantId]);
    if (existing) {
      await this.memberRepository.restoreConversation(existing.id, actor.userId);
      return existing;
    }

    const timestamp = nowIso();
    const conversation = new Conversation(
      createId("conv"),
      "private",
      actor.userId,
      timestamp,
      timestamp
    );

    await this.conversationRepository.save(conversation);
    await this.memberRepository.saveMany([
      new ConversationMember(createId("member"), conversation.id, actor.userId, "owner", timestamp),
      new ConversationMember(createId("member"), conversation.id, participantId, "member", timestamp)
    ]);

    return conversation;
  }

  async createGroupConversation(actor: Actor, title: string, memberIds: string[]): Promise<Conversation> {
    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      throw new ValidationError("group title is required");
    }

    const uniqueMembers = Array.from(new Set([actor.userId, ...memberIds])).filter(Boolean);
    if (uniqueMembers.length < 3) {
      throw new ValidationError("group conversation requires at least three members including actor");
    }

    const timestamp = nowIso();
    const conversation = new Conversation(
      createId("conv"),
      "group",
      actor.userId,
      timestamp,
      timestamp,
      undefined,
      normalizedTitle
    );

    await this.conversationRepository.save(conversation);
    await this.memberRepository.saveMany(
      uniqueMembers.map(
        (memberId) =>
          new ConversationMember(
            createId("member"),
            conversation.id,
            memberId,
            memberId === actor.userId ? "owner" : "member",
            timestamp
          )
      )
    );

    return conversation;
  }

  async updateGroupConversation(actor: Actor, conversationId: string, title: string): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    const actorMember = await this.requireGroupOwner(conversation, actor.userId);
    void actorMember;

    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      throw new ValidationError("group title is required");
    }

    conversation.title = normalizedTitle;
    conversation.updatedAt = nowIso();
    await this.conversationRepository.save(conversation);

    return conversation;
  }

  async transitionConversationToPublication(
    actor: Actor,
    conversationId: string,
    publicationId: string
  ): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    await this.requireGroupOwner(conversation, actor.userId);

    if (!publicationId.trim()) {
      throw new ValidationError("publicationId is required");
    }

    if (conversation.source.type === "publication") {
      throw new ValidationError("conversation is already bound to a publication");
    }

    await this.publicationAdapter.assertCanTransitionConversationToPublication({
      actorId: actor.userId,
      conversationId: conversation.id,
      publicationId: publicationId.trim()
    });

    conversation.source = {
      type: "publication",
      sourceId: publicationId.trim(),
      transitionedAt: nowIso(),
      transitionedBy: actor.userId
    };
    conversation.updatedAt = nowIso();
    await this.conversationRepository.save(conversation);

    // TODO: enforce publication conversation policy in messages/send/read/ws join once
    // legacy/core publication contracts are finalized.
    return conversation;
  }

  async leaveGroupConversation(actor: Actor, conversationId: string): Promise<GroupMembershipMutationResult> {
    const conversation = await this.requireConversation(conversationId);
    const actorMember = await this.requireGroupMember(conversation, actor.userId);
    const members = await this.memberRepository.listByConversationId(conversation.id);

    if (members.length <= 2) {
      throw new ValidationError("group conversation must keep at least two members");
    }

    await this.memberRepository.removeMember(conversation.id, actor.userId);

    if (actorMember.role === "owner") {
      const remainingMembers = members
        .filter((member) => member.userId !== actor.userId)
        .sort((left, right) => {
          const joinedAtOrder = left.joinedAt.localeCompare(right.joinedAt);
          if (joinedAtOrder !== 0) {
            return joinedAtOrder;
          }

          return left.userId.localeCompare(right.userId);
        });
      const nextOwner = remainingMembers[0];
      if (!nextOwner) {
        throw new ValidationError("group conversation requires a remaining owner");
      }

      await this.memberRepository.saveMany([
        new ConversationMember(
          nextOwner.id,
          nextOwner.conversationId,
          nextOwner.userId,
          "owner",
          nextOwner.joinedAt,
          nextOwner.lastReadMessageId
        )
      ]);
    }

    conversation.updatedAt = nowIso();
    await this.conversationRepository.save(conversation);

    return {
      conversationId: conversation.id,
      affectedUserId: actor.userId,
      membersCount: members.length - 1
    };
  }

  async removeGroupMember(
    actor: Actor,
    conversationId: string,
    targetUserId: string
  ): Promise<GroupMembershipMutationResult> {
    if (!targetUserId || targetUserId === actor.userId) {
      throw new ValidationError("use leaveGroupConversation to remove yourself from a group");
    }

    const conversation = await this.requireConversation(conversationId);
    await this.requireGroupOwner(conversation, actor.userId);

    const targetMember = await this.requireGroupMember(conversation, targetUserId);
    if (targetMember.role === "owner") {
      throw new ValidationError("removing another owner is not supported");
    }

    const members = await this.memberRepository.listByConversationId(conversation.id);
    if (members.length <= 2) {
      throw new ValidationError("group conversation must keep at least two members");
    }

    await this.memberRepository.removeMember(conversation.id, targetUserId);
    conversation.updatedAt = nowIso();
    await this.conversationRepository.save(conversation);

    return {
      conversationId: conversation.id,
      affectedUserId: targetUserId,
      membersCount: members.length - 1
    };
  }

  async assertConversationMember(conversationId: string, actor: Actor): Promise<void> {
    const isMember = await this.memberRepository.isActiveMember(conversationId, actor.userId);
    if (!isMember) {
      throw new AuthorizationError("actor is not a conversation member");
    }
  }

  async assertConversationReadable(conversationIdOrConversation: string | Conversation, actor: Actor): Promise<void> {
    const conversation = await this.resolveConversation(conversationIdOrConversation);
    const isActiveMember = await this.memberRepository.isActiveMember(conversation.id, actor.userId);
    if (isActiveMember) {
      await this.assertPublicationPolicy(conversation, actor, "read", true);
      return;
    }

    await this.assertPublicationPolicy(conversation, actor, "read", false);
  }

  async assertConversationWritable(conversationIdOrConversation: string | Conversation, actor: Actor): Promise<void> {
    const conversation = await this.resolveConversation(conversationIdOrConversation);
    await this.assertConversationMember(conversation.id, actor);
    await this.assertPublicationPolicy(conversation, actor, "post", true);
  }

  async deleteConversation(actor: Actor, conversationId: string): Promise<DeleteConversationResult> {
    const conversation = await this.requireConversation(conversationId);
    await this.assertConversationMember(conversation.id, actor);

    const hiddenAt = nowIso();
    await this.memberRepository.hideConversation(conversation.id, actor.userId, hiddenAt);

    return {
      conversationId: conversation.id,
      affectedUserId: actor.userId,
      deletedForSelfOnly: true,
      hiddenAt
    };
  }

  private async requireConversation(conversationId: string): Promise<Conversation> {
    const conversation = await this.conversationRepository.findById(conversationId);
    if (!conversation) {
      throw new NotFoundError(`conversation not found: ${conversationId}`);
    }

    return conversation;
  }

  private async resolveConversation(conversationIdOrConversation: string | Conversation): Promise<Conversation> {
    return typeof conversationIdOrConversation === "string"
      ? this.requireConversation(conversationIdOrConversation)
      : conversationIdOrConversation;
  }

  private async requireGroupMember(conversation: Conversation, userId: string): Promise<ConversationMember> {
    if (conversation.type !== "group") {
      throw new ValidationError("group-only operation");
    }

    const member = await this.memberRepository.findMember(conversation.id, userId);
    if (!member) {
      throw new AuthorizationError("actor is not a conversation member");
    }

    return member;
  }

  private async requireGroupOwner(conversation: Conversation, userId: string): Promise<ConversationMember> {
    const member = await this.requireGroupMember(conversation, userId);
    if (member.role !== "owner") {
      throw new AuthorizationError("group owner permissions required");
    }

    return member;
  }

  private async assertPublicationPolicy(
    conversation: Conversation,
    actor: Actor,
    operation: "read" | "post"
    ,
    isMember: boolean
  ): Promise<void> {
    if (conversation.source.type !== "publication") {
      if (!isMember) {
        throw new AuthorizationError("actor is not a conversation member");
      }

      return;
    }

    const publicationId = conversation.source.sourceId;
    if (!publicationId) {
      throw new ValidationError("publication-bound conversation is missing sourceId");
    }

    const policy = await this.publicationAdapter.getPublicationConversationPolicy(publicationId);
    if (!policy) {
      throw new AuthorizationError("publication policy is unavailable for the conversation");
    }

    const runtimeRule = publicationPolicyContract.runtimeRules[operation];
    if (runtimeRule.deniesWhenArchived && policy.isArchived) {
      throw new AuthorizationError("publication conversation is archived");
    }

    if (policy.access === "disabled") {
      throw new AuthorizationError("publication conversation is disabled");
    }

    if (operation === "read" && !policy.canRead) {
      throw new AuthorizationError("publication conversation read is denied");
    }

    if (operation === "post" && !policy.canPost) {
      throw new AuthorizationError("publication conversation posting is denied");
    }

    if (isMember) {
      return;
    }

    if (runtimeRule.requiresMembership) {
      throw new AuthorizationError("actor is not a conversation member");
    }

    const isAudienceMember =
      runtimeRule.allowsAudienceExpansion &&
      policy.access === "publication_audience" &&
      Boolean(policy.audienceUserIds?.includes(actor.userId));
    const isPublicRead =
      operation === "read" &&
      runtimeRule.allowsPublicRead &&
      policy.access === "public_read";

    if (!isAudienceMember && !isPublicRead) {
      throw new AuthorizationError("actor is not allowed by publication audience policy");
    }
  }

  private dedupeConversations(conversations: Conversation[]): Conversation[] {
    const unique = new Map<string, Conversation>();
    for (const conversation of conversations) {
      unique.set(conversation.id, conversation);
    }

    return [...unique.values()];
  }

  private async buildSummary(conversation: Conversation, actor: Actor): Promise<ConversationSummary> {
    const members = await this.memberRepository.listByConversationId(conversation.id);
    const readState = await this.readStateRepository.find(conversation.id, actor.userId);
    const unreadCount = await this.messageRepository.countUnreadAfter(
      conversation.id,
      readState?.lastReadMessageId ?? null,
      actor.userId
    );

    let peer: ConversationSummary["peer"];
    if (conversation.type === "private") {
      const peerId = members.find((member) => member.userId !== actor.userId)?.userId;
      if (peerId) {
        const [profile] = await this.userProfileAdapter.getProfiles([peerId]);
        if (profile) {
          peer = {
            userId: profile.userId,
            login: profile.login,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl
          };
        }
      }
    }

    return {
      id: conversation.id,
      type: conversation.type,
      title: conversation.title,
      createdBy: conversation.createdBy,
      createdAt: conversation.createdAt,
      updatedAt: conversation.updatedAt,
      lastMessageAt: conversation.lastMessageAt,
      unreadCount,
      lastReadMessageId: readState?.lastReadMessageId ?? undefined,
      memberIds: members.map((member) => member.userId),
      membersCount: members.length,
      peer,
      source: {
        type: conversation.source.type,
        sourceId: conversation.source.sourceId,
        transitionedAt: conversation.source.transitionedAt,
        transitionedBy: conversation.source.transitionedBy
      }
    };
  }
}
