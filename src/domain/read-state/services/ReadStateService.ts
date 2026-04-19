import { ValidationError } from "@yzay-network/common/errors";

import { ConversationMemberRepository } from "../../conversations/repositories/ConversationMemberRepository.js";
import { ConversationService } from "../../conversations/services/ConversationService.js";
import { MessageRepository } from "../../messages/repositories/MessageRepository.js";
import { ReadState } from "../entities/ReadState.js";
import { ReadStateRepository } from "../repositories/ReadStateRepository.js";

import { EventBus } from "#domain/ports/EventBus.js";
import { TransactionManager } from "#shared/persistence/TransactionManager.js";
import { Actor } from "#shared/types/Actor.js";
import { nowIso } from "#shared/utils/date.js";

export class ReadStateService {
  constructor(
    private readonly memberRepository: ConversationMemberRepository,
    private readonly readStateRepository: ReadStateRepository,
    private readonly messageRepository: MessageRepository,
    private readonly conversationService: ConversationService,
    private readonly eventBus: EventBus,
    private readonly transactionManager: TransactionManager
  ) {}

  async markConversationRead(
    actor: Actor,
    conversationId: string,
    messageId: string | null
  ): Promise<ReadState> {
    await this.conversationService.assertConversationReadable(conversationId, actor);

    if (messageId) {
      const belongsToConversation = await this.messageRepository.existsInConversation(
        messageId,
        conversationId
      );
      if (!belongsToConversation) {
        throw new ValidationError("message does not belong to the conversation");
      }
    }

    const state: ReadState = {
      conversationId,
      userId: actor.userId,
      lastReadMessageId: messageId,
      updatedAt: nowIso()
    };
    await this.transactionManager.runInTransaction(async (transaction) => {
      await Promise.all([
        this.readStateRepository.save(state, transaction),
        this.memberRepository.updateLastReadMessageId(
          conversationId,
          actor.userId,
          messageId,
          transaction
        )
      ]);
    });

    await this.eventBus.publish({
      name: "chat.read_state.updated",
      payload: {
        conversationId: state.conversationId,
        userId: state.userId,
        lastReadMessageId: state.lastReadMessageId,
        updatedAt: state.updatedAt
      }
    });

    return state;
  }
}
