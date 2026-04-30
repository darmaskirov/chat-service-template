import { NotFoundError, PermissionError, ValidationError } from "#shared/errors/index.js";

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
import { SocialGraphAdapter } from "#domain/ports/SocialGraphAdapter.js";
import { UserProfileAdapter } from "#domain/ports/UserProfileAdapter.js";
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
    private readonly userProfileAdapter: UserProfileAdapter
  ) {}

  async listForActor(actor: Actor): Promise<ConversationSummary[]> {
    const memberships = await this.memberRepository.listByActorId(actor.userId);
    const visibleMemberships = memberships.filter((membership) => !membership.hiddenAt);
    const readableConversationIds = visibleMemberships.map((membership) => membership.conversationId);
    const lastReadMessageIdByConversationId = Object.fromEntries(
      visibleMemberships.map((membership) => [
        membership.conversationId,
        membership.lastReadMessageId ?? null
      ])
    );
    const conversations = await this.conversationRepository.listByIds(readableConversationIds);
    const membersByConversationId = this.groupMembersByConversationId(
      await this.memberRepository.listByConversationIds(readableConversationIds)
    );
    const unreadCountByConversationId = await this.messageRepository.countUnreadByConversationIds(
      readableConversationIds,
      actor.userId,
      lastReadMessageIdByConversationId
    );
    const peerIds = [...new Set(
      conversations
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
    const summaries = conversations.map((conversation) =>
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
      uniqueMembers.map((memberId) => ({
        id: createId("member"),
        conversationId: conversation.id,
        userId: memberId,
        role: memberId === actor.userId ? "owner" : "member",
        joinedAt: timestamp
      }))
    );

    return conversation;
  }

  async updateGroupConversation(actor: Actor, conversationId: string, title: string): Promise<Conversation> {
    const conversation = await this.requireConversation(conversationId);
    await this.requireGroupOwner(conversation, actor.userId);

    const normalizedTitle = title.trim();
    if (!normalizedTitle) {
      throw new ValidationError("group title is required");
    }

    conversation.title = normalizedTitle;
    conversation.updatedAt = nowIso();
    await this.conversationRepository.save(conversation);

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
    await this.assertConversationMember(conversation.id, actor);
  }

  async assertConversationWritable(conversationIdOrConversation: string | Conversation, actor: Actor): Promise<void> {
    const conversation = await this.resolveConversation(conversationIdOrConversation);
    await this.assertConversationMember(conversation.id, actor);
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
        type: "native"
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
        type: "native"
      }
    };
  }
}
