import { NotFoundError, ValidationError } from "@yzay-network/common/errors";

import { Conversation } from "../../conversations/entities/Conversation.js";
import { ConversationMemberRepository } from "../../conversations/repositories/ConversationMemberRepository.js";
import { ConversationRepository } from "../../conversations/repositories/ConversationRepository.js";
import { ConversationService } from "../../conversations/services/ConversationService.js";
import { ReadStateRepository } from "../../read-state/repositories/ReadStateRepository.js";
import { MessageHistoryPage } from "../contracts/MessageDtos.js";
import { Message } from "../entities/Message.js";
import { MessageRepository } from "../repositories/MessageRepository.js";

import { EventBus } from "#domain/ports/EventBus.js";
import { MediaAdapter, MediaAttachment } from "#domain/ports/MediaAdapter.js";
import { NotificationAdapter } from "#domain/ports/NotificationAdapter.js";
import { SocialGraphAdapter } from "#domain/ports/SocialGraphAdapter.js";
import { TransactionManager } from "#shared/persistence/TransactionManager.js";
import { Actor } from "#shared/types/Actor.js";
import { nowIso } from "#shared/utils/date.js";
import { createId } from "#shared/utils/id.js";

export interface SendMessageInput {
  conversationId: string;
  text: string;
  attachments?: MediaAttachment[];
}

export class MessageService {
  constructor(
    private readonly conversationRepository: ConversationRepository,
    private readonly conversationMemberRepository: ConversationMemberRepository,
    private readonly messageRepository: MessageRepository,
    private readonly readStateRepository: ReadStateRepository,
    private readonly conversationService: ConversationService,
    private readonly mediaAdapter: MediaAdapter,
    private readonly socialGraphAdapter: SocialGraphAdapter,
    private readonly notificationAdapter: NotificationAdapter,
    private readonly eventBus: EventBus,
    private readonly transactionManager: TransactionManager
  ) {}

  async listMessages(
    actor: Actor,
    conversationId: string,
    cursor?: string,
    limit = 20
  ): Promise<MessageHistoryPage> {
    const conversation = await this.requireConversation(conversationId);
    await this.conversationService.assertConversationReadable(conversation, actor);

    const page = await this.messageRepository.listByConversationId(conversation.id, cursor, limit);
    return {
      items: page.items.map((message) => ({
        id: message.id,
        conversationId: message.conversationId,
        senderId: message.senderId,
        text: message.text,
        attachments: message.attachments,
        createdAt: message.createdAt,
        updatedAt: message.updatedAt,
        deletedAt: message.deletedAt
      })),
      nextCursor: page.nextCursor
    };
  }

  async sendMessage(actor: Actor, input: SendMessageInput): Promise<Message> {
    const text = input.text.trim();
    if (!text && (!input.attachments || input.attachments.length === 0)) {
      throw new ValidationError("message text or attachments are required");
    }

    const conversation = await this.requireConversation(input.conversationId);
    await this.conversationService.assertConversationWritable(conversation, actor);

    const members = await this.conversationMemberRepository.listByConversationId(conversation.id);
    await this.socialGraphAdapter.assertCanSendMessage(
      actor.userId,
      members.map((member) => member.userId)
    );

    const attachments = await this.mediaAdapter.normalizeAttachments(actor.userId, input.attachments);
    const message: Message = {
      id: createId("msg"),
      conversationId: conversation.id,
      senderId: actor.userId,
      text,
      attachments,
      createdAt: nowIso()
    };

    conversation.updatedAt = message.createdAt;
    conversation.lastMessageAt = message.createdAt;
    await this.transactionManager.runInTransaction(async (transaction) => {
      await this.messageRepository.save(message, transaction);
      await Promise.all([
        this.conversationRepository.save(conversation, transaction),
        this.readStateRepository.save(
          {
            conversationId: conversation.id,
            userId: actor.userId,
            lastReadMessageId: message.id,
            updatedAt: message.createdAt
          },
          transaction
        ),
        this.conversationMemberRepository.markMessageSent(
          conversation.id,
          actor.userId,
          message.id,
          members.map((member) => member.userId),
          transaction
        )
      ]);
    });

    await this.notificationAdapter.publishNewMessage(conversation.id, message.id);
    await this.eventBus.publish({
      name: "chat.message.created",
      payload: {
        conversationId: conversation.id,
        message: {
          id: message.id,
          conversationId: message.conversationId,
          senderId: message.senderId,
          text: message.text,
          attachments: message.attachments,
          createdAt: message.createdAt,
          updatedAt: message.updatedAt,
          deletedAt: message.deletedAt
        }
      }
    });

    return message;
  }

  private async requireConversation(conversationId: string): Promise<Conversation> {
    const conversation = await this.conversationRepository.findById(conversationId);
    if (!conversation) {
      throw new NotFoundError(`conversation not found: ${conversationId}`);
    }

    return conversation;
  }
}
