import { BaseMongoRepository } from "@yzay-network/common/mongo";
import mongoose, { type ClientSession } from "mongoose";

import {
  ConversationMemberModel,
  ConversationModel,
  MessageModel,
  MessageReactionModel,
  ReadStateModel
} from "./mongoModels.js";

import { Conversation } from "#domain/conversations/entities/Conversation.js";
import { ConversationSource } from "#domain/conversations/entities/Conversation.js";
import { ConversationMember } from "#domain/conversations/entities/ConversationMember.js";
import { ConversationMemberRepository } from "#domain/conversations/repositories/ConversationMemberRepository.js";
import { ConversationRepository } from "#domain/conversations/repositories/ConversationRepository.js";
import { Message } from "#domain/messages/entities/Message.js";
import { MessageReaction } from "#domain/messages/entities/MessageReaction.js";
import { MessageReactionRepository } from "#domain/messages/repositories/MessageReactionRepository.js";
import { MessageRepository } from "#domain/messages/repositories/MessageRepository.js";
import { ReadState } from "#domain/read-state/entities/ReadState.js";
import { ReadStateRepository } from "#domain/read-state/repositories/ReadStateRepository.js";
import { MediaAttachment } from "#integrations/media/MediaAdapter.js";
import { TransactionContext } from "#shared/persistence/TransactionContext.js";
import { toCursorPage } from "#shared/utils/cursorPagination.js";

interface ConversationDocument {
  id: string;
  type: "private" | "group";
  title?: string;
  source?: {
    type?: "native" | "publication";
    sourceId?: string;
    transitionedAt?: Date;
    transitionedBy?: string;
  };
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  lastMessageAt?: Date;
}

interface ConversationMemberDocument {
  id: string;
  conversationId: string;
  userId: string;
  role: "owner" | "member";
  joinedAt: Date;
  lastReadMessageId?: string;
  hiddenAt?: Date;
}

interface MessageDocument {
  id: string;
  conversationId: string;
  senderId: string;
  text: string;
  attachments: MediaAttachment[];
  createdAt: Date;
  updatedAt?: Date;
  deletedAt?: Date;
}

interface ReadStateDocument {
  conversationId: string;
  userId: string;
  lastReadMessageId?: string;
  updatedAt: Date;
}

interface MessageReactionDocument {
  id: string;
  messageId: string;
  actorId: string;
  emoji: string;
  createdAt: Date;
}

function toIso(value?: Date | string | null): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

function getSession(context?: TransactionContext): ClientSession | undefined {
  return context?.session as ClientSession | undefined;
}

function toConversation(document: ConversationDocument): Conversation {
  const source: ConversationSource = {
    type: document.source?.type ?? "native",
    sourceId: document.source?.sourceId,
    transitionedAt: toIso(document.source?.transitionedAt),
    transitionedBy: document.source?.transitionedBy
  };

  return new Conversation(
    document.id,
    document.type,
    document.createdBy,
    document.createdAt.toISOString(),
    document.updatedAt.toISOString(),
    toIso(document.lastMessageAt),
    document.title,
    source
  );
}

function toConversationMember(document: ConversationMemberDocument): ConversationMember {
  return new ConversationMember(
    document.id,
    document.conversationId,
    document.userId,
    document.role,
    document.joinedAt.toISOString(),
    document.lastReadMessageId,
    toIso(document.hiddenAt)
  );
}

function toMessage(document: MessageDocument): Message {
  return new Message(
    document.id,
    document.conversationId,
    document.senderId,
    document.text,
    document.attachments ?? [],
    document.createdAt.toISOString(),
    toIso(document.updatedAt),
    toIso(document.deletedAt)
  );
}

function toReadState(document: ReadStateDocument): ReadState {
  return new ReadState(
    document.conversationId,
    document.userId,
    document.lastReadMessageId ?? null,
    document.updatedAt.toISOString()
  );
}

function toMessageReaction(document: MessageReactionDocument): MessageReaction {
  return new MessageReaction(
    document.id,
    document.messageId,
    document.actorId,
    document.emoji,
    document.createdAt.toISOString()
  );
}

export class MongoConversationRepository
  extends BaseMongoRepository
  implements ConversationRepository
{
  constructor(connection: mongoose.Connection = mongoose.connection) {
    super(connection);
  }

  async findById(id: string): Promise<Conversation | null> {
    const document = (await ConversationModel.findOne({ id }).lean()) as ConversationDocument | null;
    return document ? toConversation(document) : null;
  }

  async listByIds(ids: string[]): Promise<Conversation[]> {
    const documents = (await ConversationModel.find({ id: { $in: ids } })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean()) as unknown as ConversationDocument[];

    return documents.map(toConversation);
  }

  async listPublicationBound(): Promise<Conversation[]> {
    const documents = (await ConversationModel.find({ "source.type": "publication" })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean()) as unknown as ConversationDocument[];

    return documents.map(toConversation);
  }

  async findDirectByMemberIds(memberIds: string[]): Promise<Conversation | null> {
    const sorted = [...memberIds].sort();
    const matching = await ConversationMemberModel.aggregate<{ _id: string }>([
      { $match: { userId: { $in: sorted } } },
      { $group: { _id: "$conversationId", users: { $addToSet: "$userId" }, count: { $sum: 1 } } },
      { $match: { count: sorted.length, users: { $all: sorted } } }
    ]);

    if (matching.length === 0) {
      return null;
    }

    const document = (await ConversationModel.findOne({
      id: { $in: matching.map((item) => item._id) },
      type: "private"
    }).lean()) as ConversationDocument | null;

    return document ? toConversation(document) : null;
  }

  async save(conversation: Conversation, context?: TransactionContext): Promise<Conversation> {
    await ConversationModel.updateOne(
      { id: conversation.id },
      {
        $set: {
          id: conversation.id,
          type: conversation.type,
          title: conversation.title,
          source: {
            type: conversation.source.type,
            sourceId: conversation.source.sourceId,
            transitionedAt: conversation.source.transitionedAt
              ? new Date(conversation.source.transitionedAt)
              : undefined,
            transitionedBy: conversation.source.transitionedBy
          },
          createdBy: conversation.createdBy,
          createdAt: new Date(conversation.createdAt),
          updatedAt: new Date(conversation.updatedAt),
          lastMessageAt: conversation.lastMessageAt ? new Date(conversation.lastMessageAt) : undefined
        }
      },
      { upsert: true, session: getSession(context) }
    );

    return conversation;
  }
}

export class MongoConversationMemberRepository
  extends BaseMongoRepository
  implements ConversationMemberRepository
{
  constructor(connection: mongoose.Connection = mongoose.connection) {
    super(connection);
  }

  async listByConversationId(conversationId: string): Promise<ConversationMember[]> {
    const documents = (await ConversationMemberModel.find({ conversationId }).lean()) as unknown as ConversationMemberDocument[];
    return documents.map(toConversationMember);
  }

  async listByConversationIds(conversationIds: string[]): Promise<ConversationMember[]> {
    if (!conversationIds.length) {
      return [];
    }

    const documents = (await ConversationMemberModel.find({
      conversationId: { $in: conversationIds }
    }).lean()) as unknown as ConversationMemberDocument[];
    return documents.map(toConversationMember);
  }

  async listByActorId(userId: string): Promise<ConversationMember[]> {
    const documents = (await ConversationMemberModel.find({ userId }).lean()) as unknown as ConversationMemberDocument[];
    return documents.map(toConversationMember);
  }

  async isMember(conversationId: string, userId: string): Promise<boolean> {
    return Boolean(await ConversationMemberModel.exists({ conversationId, userId }));
  }

  async isActiveMember(conversationId: string, userId: string): Promise<boolean> {
    return Boolean(
      await ConversationMemberModel.exists({
        conversationId,
        userId,
        hiddenAt: { $exists: false }
      })
    );
  }

  async findMember(conversationId: string, userId: string): Promise<ConversationMember | null> {
    const document = (await ConversationMemberModel.findOne({
      conversationId,
      userId
    }).lean()) as ConversationMemberDocument | null;

    return document ? toConversationMember(document) : null;
  }

  async saveMany(members: ConversationMember[], context?: TransactionContext): Promise<void> {
    if (!members.length) {
      return;
    }

    await ConversationMemberModel.bulkWrite(
      members.map((member) => ({
        updateOne: {
          filter: {
            conversationId: member.conversationId,
            userId: member.userId
          },
          update: {
            $set: {
              id: member.id,
              conversationId: member.conversationId,
              userId: member.userId,
              role: member.role,
              joinedAt: new Date(member.joinedAt),
              lastReadMessageId: member.lastReadMessageId,
              hiddenAt: member.hiddenAt ? new Date(member.hiddenAt) : undefined
            }
          },
          upsert: true
        }
      })),
      { session: getSession(context) }
    );
  }

  async removeMember(
    conversationId: string,
    userId: string,
    context?: TransactionContext
  ): Promise<void> {
    await ConversationMemberModel.deleteOne(
      { conversationId, userId },
      { session: getSession(context) }
    );
  }

  async hideConversation(
    conversationId: string,
    userId: string,
    hiddenAt: string,
    context?: TransactionContext
  ): Promise<void> {
    await ConversationMemberModel.updateOne(
      { conversationId, userId },
      { $set: { hiddenAt: new Date(hiddenAt) } },
      { session: getSession(context) }
    );
  }

  async restoreConversation(
    conversationId: string,
    userId: string,
    context?: TransactionContext
  ): Promise<void> {
    await ConversationMemberModel.updateOne(
      { conversationId, userId },
      { $unset: { hiddenAt: "" } },
      { session: getSession(context) }
    );
  }

  async restoreConversationForUsers(
    conversationId: string,
    userIds: string[],
    context?: TransactionContext
  ): Promise<void> {
    if (!userIds.length) {
      return;
    }

    await ConversationMemberModel.updateMany(
      { conversationId, userId: { $in: userIds } },
      { $unset: { hiddenAt: "" } },
      { session: getSession(context) }
    );
  }

  async markMessageSent(
    conversationId: string,
    userId: string,
    messageId: string,
    participantIds: string[],
    context?: TransactionContext
  ): Promise<void> {
    const operations: mongoose.AnyBulkWriteOperation[] = [
      {
        updateOne: {
          filter: { conversationId, userId },
          update: {
            $set: { lastReadMessageId: messageId },
            $unset: { hiddenAt: "" }
          }
        }
      }
    ];

    if (participantIds.length) {
      operations.push({
        updateMany: {
          filter: { conversationId, userId: { $in: participantIds } },
          update: { $unset: { hiddenAt: "" } }
        }
      });
    }

    await ConversationMemberModel.bulkWrite(operations, {
      session: getSession(context)
    });
  }

  async updateLastReadMessageId(
    conversationId: string,
    userId: string,
    lastReadMessageId: string | null,
    context?: TransactionContext
  ): Promise<void> {
    await ConversationMemberModel.updateOne(
      { conversationId, userId },
      { $set: { lastReadMessageId: lastReadMessageId ?? undefined } },
      { session: getSession(context) }
    );
  }
}

export class MongoMessageRepository extends BaseMongoRepository implements MessageRepository {
  constructor(connection: mongoose.Connection = mongoose.connection) {
    super(connection);
  }

  async listByConversationId(
    conversationId: string,
    cursor?: string,
    limit = 20
  ): Promise<{ items: Message[]; nextCursor: string | null }> {
    let cursorCreatedAt: Date | undefined;
    if (cursor) {
      const cursorMessage = (await MessageModel.findOne({
        id: cursor,
        conversationId
      }).lean()) as MessageDocument | null;
      cursorCreatedAt = cursorMessage?.createdAt;
    }

    const query: Record<string, unknown> = {
      conversationId,
      deletedAt: { $exists: false }
    };

    if (cursorCreatedAt) {
      query.createdAt = { $lt: cursorCreatedAt };
    }

    const documents = (await MessageModel.find(query)
      .sort({ createdAt: -1 })
      .limit(limit + 1)
      .lean()) as unknown as MessageDocument[];

    const page = toCursorPage(documents.map(toMessage).reverse(), limit);

    return {
      items: page.items,
      nextCursor: page.nextCursor
    };
  }

  async findById(messageId: string): Promise<Message | null> {
    const document = (await MessageModel.findOne({ id: messageId }).lean()) as MessageDocument | null;
    return document ? toMessage(document) : null;
  }

  async existsInConversation(messageId: string, conversationId: string): Promise<boolean> {
    return Boolean(await MessageModel.exists({ id: messageId, conversationId }));
  }

  async save(message: Message, context?: TransactionContext): Promise<Message> {
    await MessageModel.updateOne(
      { id: message.id },
      {
        $set: {
          id: message.id,
          conversationId: message.conversationId,
          senderId: message.senderId,
          text: message.text,
          attachments: message.attachments,
          createdAt: new Date(message.createdAt),
          updatedAt: message.updatedAt ? new Date(message.updatedAt) : undefined,
          deletedAt: message.deletedAt ? new Date(message.deletedAt) : undefined
        }
      },
      { upsert: true, session: getSession(context) }
    );

    return message;
  }

  async countUnreadAfter(
    conversationId: string,
    lastReadMessageId: string | null,
    userId: string
  ): Promise<number> {
    let createdAtFilter: Date | undefined;
    if (lastReadMessageId) {
      const lastReadMessage = (await MessageModel.findOne({
        id: lastReadMessageId,
        conversationId
      }).lean()) as MessageDocument | null;
      createdAtFilter = lastReadMessage?.createdAt;
    }

    const query: Record<string, unknown> = {
      conversationId,
      senderId: { $ne: userId },
      deletedAt: { $exists: false }
    };

    if (createdAtFilter) {
      query.createdAt = { $gt: createdAtFilter };
    }

    return MessageModel.countDocuments(query);
  }

  async countUnreadByConversationIds(
    conversationIds: string[],
    userId: string,
    lastReadMessageIdsByConversationId: Record<string, string | null | undefined>
  ): Promise<Map<string, number>> {
    if (!conversationIds.length) {
      return new Map();
    }

    const lastReadMessageIds = [...new Set(
      Object.values(lastReadMessageIdsByConversationId).filter(
        (messageId): messageId is string => Boolean(messageId)
      )
    )];

    const lastReadMessages = lastReadMessageIds.length
      ? ((await MessageModel.find(
          { id: { $in: lastReadMessageIds } },
          { id: 1, conversationId: 1, createdAt: 1, _id: 0 }
        ).lean()) as Array<Pick<MessageDocument, "id" | "conversationId" | "createdAt">>)
      : [];

    const lastReadMessageByConversationId = new Map(
      lastReadMessages.map((message) => [message.conversationId, message.createdAt] as const)
    );

    const unreadScope: Array<Record<string, unknown>> = [];
    const conversationIdsWithoutCursor: string[] = [];

    for (const conversationId of conversationIds) {
      const threshold = lastReadMessageByConversationId.get(conversationId);
      if (!threshold) {
        conversationIdsWithoutCursor.push(conversationId);
        continue;
      }

      unreadScope.push({
        conversationId,
        createdAt: { $gt: threshold }
      });
    }

    if (conversationIdsWithoutCursor.length) {
      unreadScope.push({ conversationId: { $in: conversationIdsWithoutCursor } });
    }

    if (!unreadScope.length) {
      return new Map(conversationIds.map((conversationId) => [conversationId, 0] as const));
    }

    const rows = await MessageModel.aggregate<{ _id: string; count: number }>([
      {
        $match: {
          senderId: { $ne: userId },
          deletedAt: { $exists: false },
          $or: unreadScope
        }
      },
      {
        $group: {
          _id: "$conversationId",
          count: { $sum: 1 }
        }
      }
    ]);

    const counts = new Map<string, number>(
      conversationIds.map((conversationId) => [conversationId, 0] as const)
    );
    for (const row of rows) {
      counts.set(row._id, row.count);
    }

    return counts;
  }
}

export class MongoReadStateRepository
  extends BaseMongoRepository
  implements ReadStateRepository
{
  constructor(connection: mongoose.Connection = mongoose.connection) {
    super(connection);
  }

  async find(conversationId: string, userId: string): Promise<ReadState | null> {
    const document = (await ReadStateModel.findOne({
      conversationId,
      userId
    }).lean()) as ReadStateDocument | null;
    return document ? toReadState(document) : null;
  }

  async listByConversationId(conversationId: string): Promise<ReadState[]> {
    const documents = (await ReadStateModel.find({ conversationId }).lean()) as unknown as ReadStateDocument[];
    return documents.map(toReadState);
  }

  async save(readState: ReadState, context?: TransactionContext): Promise<ReadState> {
    await ReadStateModel.updateOne(
      { conversationId: readState.conversationId, userId: readState.userId },
      {
        $set: {
          conversationId: readState.conversationId,
          userId: readState.userId,
          lastReadMessageId: readState.lastReadMessageId ?? undefined,
          updatedAt: new Date(readState.updatedAt)
        }
      },
      { upsert: true, session: getSession(context) }
    );

    return readState;
  }
}

export class MongoMessageReactionRepository
  extends BaseMongoRepository
  implements MessageReactionRepository
{
  constructor(connection: mongoose.Connection = mongoose.connection) {
    super(connection);
  }

  async listByMessageId(messageId: string): Promise<MessageReaction[]> {
    const documents = (await MessageReactionModel.find({ messageId })
      .sort({ createdAt: 1 })
      .lean()) as unknown as MessageReactionDocument[];
    return documents.map(toMessageReaction);
  }

  async findByMessageActorAndEmoji(
    messageId: string,
    actorId: string,
    emoji: string
  ): Promise<MessageReaction | null> {
    const document = (await MessageReactionModel.findOne({
      messageId,
      actorId,
      emoji
    }).lean()) as MessageReactionDocument | null;
    return document ? toMessageReaction(document) : null;
  }

  async save(reaction: MessageReaction): Promise<MessageReaction> {
    await MessageReactionModel.updateOne(
      { id: reaction.id },
      {
        $set: {
          id: reaction.id,
          messageId: reaction.messageId,
          actorId: reaction.actorId,
          emoji: reaction.emoji,
          createdAt: new Date(reaction.createdAt)
        }
      },
      { upsert: true }
    );
    return reaction;
  }

  async delete(reactionId: string): Promise<void> {
    await MessageReactionModel.deleteOne({ id: reactionId });
  }
}
