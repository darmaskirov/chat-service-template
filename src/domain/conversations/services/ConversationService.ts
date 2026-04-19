import { NotFoundError, PermissionError, ValidationError } from "@yzay-network/common/errors";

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
import { PublicationAdapter } from "#domain/ports/PublicationAdapter.js";
import { SocialGraphAdapter } from "#domain/ports/SocialGraphAdapter.js";
import { UserProfileAdapter } from "#domain/ports/UserProfileAdapter.js";
import {
  publicationPolicyContract
} from "#shared/contracts/PublicationPolicyContract.js";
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
    const membershipConversationIds = new Set(
      visibleMemberships.map((membership) => membership.conversationId)
    );
    const lastReadMessageIdByConversationId = Object.fromEntries(
      visibleMemberships.map((membership) => [
        membership.conversationId,
        membership.lastReadMessageId ?? null
      ])
    );
    const membershipConversations = await this.conversationRepository.listByIds(
      visibleMemberships.map((membership) => membership.conversationId)
    );
    const publicationBoundConversations = await this.conversationRepository.listPublicationBound();
    const conversations = this.dedupeConversations([
      ...membershipConversations,
      ...publicationBoundConversations
    ]);
    const publicationPolicyCache = new Map<
      string,
      Awaited<ReturnType<PublicationAdapter["getPublicationConversationPolicy"]>>
    >();
    const readableConversations = (
      await Promise.all(
        conversations.map(async (conversation) => {
          try {
            await this.assertPublicationReadableForListing(
              conversation,
              actor,
              membershipConversationIds.has(conversation.id),
              publicationPolicyCache
            );
            return conversation;
          } catch {
            return null;
          }
        })
      )
    ).filter((conversation): conversation is Conversation => Boolean(conversation));
    const readableConversationIds = readableConversations.map((conversation) => conversation.id);
    const membersByConversationId = this.groupMembersByConversationId(
      await this.memberRepository.listByConversationIds(readableConversationIds)
    );
    const unreadCountByConversationId = await this.messageRepository.countUnreadByConversationIds(
      readableConversationIds,
      actor.userId,
      lastReadMessageIdByConversationId
    );
    const peerIds = [...new Set(
      readableConversations
        .filter((conversation) => conversation.type === "private")
        .map((conversation) =>
          membersByConversationId
            .get(conversation.id)
            ?.find((member) => member.userId !== actor.userId)?.userId
        )
        .filter((peerId): peerId is string => Boolean(peerId))
    )];
    const profilesByUserId = new Map(
      (peerIds.length ? await this.userProfileAdapter.getProfiles(peerIds) : []).map((profile) => [
        profile.userId,
        profile
      ] as const)
    );
    const summaries = readableConversations.map((conversation) =>
      this.buildSummaryFromListingContext(
        conversation,
        actor,
        membersByConversationId.get(conversation.id) ?? [],
        lastReadMessageIdByConversationId[conversation.id] ?? null,
        unreadCountByConversationId.get(conversation.id) ?? 0,
        profilesByUserId
      )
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

    const existingConversationId = await this.memberRepository.findDirectConversationIdByMemberIds([
      actor.userId,
      participantId
    ]);
    const existing = existingConversationId
      ? await this.conversationRepository.findById(existingConversationId)
      : null;
    if (existing) {
      await this.memberRepository.restoreConversation(existing.id, actor.userId);
      return existing;
    }

    const timestamp = nowIso();
    const conversation: Conversation = {
      id: createId("conv"),
      type: "private",
      createdBy: actor.userId,
      createdAt: timestamp,
      updatedAt: timestamp,
      source: { type: "native" }
    };

    await this.conversationRepository.save(conversation);
    await this.memberRepository.saveMany([
      {
        id: createId("member"),
        conversationId: conversation.id,
        userId: actor.userId,
        role: "owner",
        joinedAt: timestamp
      },
      {
        id: createId("member"),
        conversationId: conversation.id,
        userId: participantId,
        role: "member",
        joinedAt: timestamp
      }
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
    const conversation: Conversation = {
      id: createId("conv"),
      type: "group",
      createdBy: actor.userId,
      createdAt: timestamp,
      updatedAt: timestamp,
      title: normalizedTitle,
      source: { type: "native" }
    };

    await this.conversationRepository.save(conversation);
    await this.memberRepository.saveMany(
      uniqueMembers.map(
        (memberId) => ({
          id: createId("member"),
          conversationId: conversation.id,
          userId: memberId,
          role: memberId === actor.userId ? "owner" : "member",
          joinedAt: timestamp
        })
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
        {
          id: nextOwner.id,
          conversationId: nextOwner.conversationId,
          userId: nextOwner.userId,
          role: "owner",
          joinedAt: nextOwner.joinedAt,
          lastReadMessageId: nextOwner.lastReadMessageId
        }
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
      throw new PermissionError("actor is not a conversation member");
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
      throw new PermissionError("actor is not a conversation member");
    }

    return member;
  }

  private async requireGroupOwner(conversation: Conversation, userId: string): Promise<ConversationMember> {
    const member = await this.requireGroupMember(conversation, userId);
    if (member.role !== "owner") {
      throw new PermissionError("group owner permissions required");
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
        throw new PermissionError("actor is not a conversation member");
      }

      return;
    }

    const publicationId = conversation.source.sourceId;
    if (!publicationId) {
      throw new ValidationError("publication-bound conversation is missing sourceId");
    }

    const policy = await this.publicationAdapter.getPublicationConversationPolicy(publicationId);
    this.assertPublicationPolicyWithResolvedPolicy(actor, operation, isMember, policy);
  }

  private async assertPublicationReadableForListing(
    conversation: Conversation,
    actor: Actor,
    isMember: boolean,
    policyCache: Map<string, Awaited<ReturnType<PublicationAdapter["getPublicationConversationPolicy"]>>>
  ): Promise<void> {
    if (conversation.source.type !== "publication") {
      if (!isMember) {
        throw new PermissionError("actor is not a conversation member");
      }

      return;
    }

    const publicationId = conversation.source.sourceId;
    if (!publicationId) {
      throw new ValidationError("publication-bound conversation is missing sourceId");
    }

    let policy = policyCache.get(publicationId);
    if (policy === undefined) {
      policy = await this.publicationAdapter.getPublicationConversationPolicy(publicationId);
      policyCache.set(publicationId, policy);
    }

    this.assertPublicationPolicyWithResolvedPolicy(actor, "read", isMember, policy);
  }

  private assertPublicationPolicyWithResolvedPolicy(
    actor: Actor,
    operation: "read" | "post",
    isMember: boolean,
    policy: Awaited<ReturnType<PublicationAdapter["getPublicationConversationPolicy"]>>
  ): void {
    if (!policy) {
      throw new PermissionError("publication policy is unavailable for the conversation");
    }

    const runtimeRule = publicationPolicyContract.runtimeRules[operation];
    if (runtimeRule.deniesWhenArchived && policy.isArchived) {
      throw new PermissionError("publication conversation is archived");
    }

    if (policy.access === "disabled") {
      throw new PermissionError("publication conversation is disabled");
    }

    if (operation === "read" && !policy.canRead) {
      throw new PermissionError("publication conversation read is denied");
    }

    if (operation === "post" && !policy.canPost) {
      throw new PermissionError("publication conversation posting is denied");
    }

    if (isMember) {
      return;
    }

    if (runtimeRule.requiresMembership) {
      throw new PermissionError("actor is not a conversation member");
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
      throw new PermissionError("actor is not allowed by publication audience policy");
    }
  }

  private dedupeConversations(conversations: Conversation[]): Conversation[] {
    const unique = new Map<string, Conversation>();
    for (const conversation of conversations) {
      unique.set(conversation.id, conversation);
    }

    return [...unique.values()];
  }

  private groupMembersByConversationId(
    members: ConversationMember[]
  ): Map<string, ConversationMember[]> {
    const membersByConversationId = new Map<string, ConversationMember[]>();

    for (const member of members) {
      const bucket = membersByConversationId.get(member.conversationId);
      if (bucket) {
        bucket.push(member);
        continue;
      }

      membersByConversationId.set(member.conversationId, [member]);
    }

    return membersByConversationId;
  }

  private buildSummaryFromListingContext(
    conversation: Conversation,
    actor: Actor,
    members: ConversationMember[],
    lastReadMessageId: string | null,
    unreadCount: number,
    profilesByUserId: Map<
      string,
      Awaited<ReturnType<UserProfileAdapter["getProfiles"]>>[number]
    >
  ): ConversationSummary {
    let peer: ConversationSummary["peer"];
    if (conversation.type === "private") {
      const peerId = members.find((member) => member.userId !== actor.userId)?.userId;
      const profile = peerId ? profilesByUserId.get(peerId) : undefined;
      if (profile) {
        peer = {
          userId: profile.userId,
          login: profile.login,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl
        };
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
      lastReadMessageId: lastReadMessageId ?? undefined,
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
