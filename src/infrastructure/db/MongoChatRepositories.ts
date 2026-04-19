import { BaseMongoRepository, type MongoosePersistence } from "@yzay-network/common/mongo";
import mongoose, { type ClientSession } from "mongoose";

import {
  conversationMemberSchema,
  conversationSchema,
  ConversationMemberModel,
  ConversationModel,
  messageReactionSchema,
  MessageModel,
  MessageReactionModel,
  messageSchema,
  readStateSchema,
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
import { MediaAttachment } from "#domain/ports/MediaAdapter.js";
import { ReadState } from "#domain/read-state/entities/ReadState.js";
import { ReadStateRepository } from "#domain/read-state/repositories/ReadStateRepository.js";
import { TransactionContext } from "#shared/persistence/TransactionContext.js";

type ConversationDocument = MongoosePersistence<typeof conversationSchema>;
type ConversationMemberDocument = MongoosePersistence<typeof conversationMemberSchema>;
type MessageDocument = MongoosePersistence<typeof messageSchema> & {
  attachments: MediaAttachment[];
};
type ReadStateDocument = MongoosePersistence<typeof readStateSchema>;
type MessageReactionDocument = MongoosePersistence<typeof messageReactionSchema>;

function toIso(value?: Date | string | null): string | undefined {
  return value ? new Date(value).toISOString() : undefined;
}

function getSession(context?: TransactionContext): ClientSession | undefined {
  return context?.session as ClientSession | undefined;
}

function toObjectId(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

function toConversation(document: ConversationDocument): Conversation {
  const source: ConversationSource = {
    type: document.source?.type ?? "native",
    sourceId: document.source?.sourceId ?? undefined,
    transitionedAt: toIso(document.source?.transitionedAt),
    transitionedBy: document.source?.transitionedBy ?? undefined
  };

  return {
    id: document._id.toString(),
    type: document.type,
    createdBy: document.createdBy,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
    lastMessageAt: toIso(document.lastMessageAt),
    title: document.title ?? undefined,
    source
  };
}

function toConversationMember(document: ConversationMemberDocument): ConversationMember {
  return {
    id: document._id.toString(),
    conversationId: document.conversationId,
    userId: document.userId,
    role: document.role,
    joinedAt: document.joinedAt.toISOString(),
    lastReadMessageId: document.lastReadMessageId ?? undefined,
    hiddenAt: toIso(document.hiddenAt)
  };
}

function toMessage(document: MessageDocument): Message {
  return {
    id: document._id.toString(),
    conversationId: document.conversationId,
    senderId: document.senderId,
    text: document.text,
    attachments: document.attachments ?? [],
    createdAt: document.createdAt.toISOString(),
    updatedAt: toIso(document.updatedAt),
    deletedAt: toIso(document.deletedAt)
  };
}

function toReadState(document: ReadStateDocument): ReadState {
  return {
    conversationId: document.conversationId,
    userId: document.userId,
    lastReadMessageId: document.lastReadMessageId ?? null,
    updatedAt: document.updatedAt.toISOString()
  };
}

function toMessageReaction(document: MessageReactionDocument): MessageReaction {
  return {
    id: document._id.toString(),
    messageId: document.messageId,
    actorId: document.actorId,
    emoji: document.emoji,
    createdAt: document.createdAt.toISOString()
  };
}

export class MongoConversationRepository
  extends BaseMongoRepository
  implements ConversationRepository
{
  constructor(connection: mongoose.Connection = mongoose.connection) {
    super(connection);
  }

  async findById(id: string): Promise<Conversation | null> {
    const document = (await ConversationModel.findById(toObjectId(id)).lean()) as ConversationDocument | null;
    return document ? toConversation(document) : null;
  }

  async listByIds(ids: string[]): Promise<Conversation[]> {
    const documents = (await ConversationModel.find({ _id: { $in: ids.map((id) => toObjectId(id)) } })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean()) as unknown as ConversationDocument[];

    return documents.map(toConversation);
  }

  async listPublicationBound(): Promise<Conversation[]> {
    const documents = (await ConversationModel.find({
      "source.type": "publication"
    })
      .sort({ lastMessageAt: -1, updatedAt: -1 })
      .lean()) as unknown as ConversationDocument[];

    return documents.map(toConversation);
  }

  async save(conversation: Conversation, context?: TransactionContext): Promise<Conversation> {
    await ConversationModel.updateOne(
      { _id: toObjectId(conversation.id) },
      {
        $set: {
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

  async findDirectConversationIdByMemberIds(memberIds: string[]): Promise<string | null> {
    const sorted = [...memberIds].sort();
    const matching = await ConversationMemberModel.aggregate<{ _id: string }>([
      {
        $group: {
          _id: "$conversationId",
          users: { $addToSet: "$userId" },
          count: { $sum: 1 }
        }
      },
      {
        $match: {
          count: sorted.length,
          users: { $all: sorted }
        }
      },
      {
        $lookup: {
          from: ConversationModel.collection.name,
          let: { conversationId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: [{ $toString: "$_id" }, "$$conversationId"]
                }
              }
            }
          ],
          as: "conversation"
        }
      },
      { $unwind: "$conversation" },
      { $match: { "conversation.type": "private" } }
    ]);

    return matching[0]?._id ?? null;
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
            _id: toObjectId(member.id)
          },
          update: {
            $set: {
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
        _id: toObjectId(cursor),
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

    const page = this.paginateCursor(documents.map(toMessage).reverse(), limit);

    return {
      items: page.items,
      nextCursor: page.nextCursor
    };
  }

  async findById(messageId: string): Promise<Message | null> {
    const document = (await MessageModel.findById(toObjectId(messageId)).lean()) as MessageDocument | null;
    return document ? toMessage(document) : null;
  }

  async existsInConversation(messageId: string, conversationId: string): Promise<boolean> {
    return Boolean(await MessageModel.exists({ _id: toObjectId(messageId), conversationId }));
  }

  async save(message: Message, context?: TransactionContext): Promise<Message> {
    await MessageModel.updateOne(
      { _id: toObjectId(message.id) },
      {
        $set: {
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
        _id: toObjectId(lastReadMessageId),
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
          { _id: { $in: lastReadMessageIds.map((id) => toObjectId(id)) } },
          { conversationId: 1, createdAt: 1 }
        ).lean()) as Array<Pick<MessageDocument, "_id" | "conversationId" | "createdAt">>)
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
      { _id: toObjectId(reaction.id) },
      {
        $set: {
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
    await MessageReactionModel.deleteOne({ _id: toObjectId(reactionId) });
  }
}
