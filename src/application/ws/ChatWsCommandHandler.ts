import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { MessageService } from "#domain/messages/services/MessageService.js";
import { MediaAttachment } from "#domain/ports/MediaAdapter.js";
import { ReadStateService } from "#domain/read-state/services/ReadStateService.js";
import { createTypingEvent } from "#domain/typing/typingEvents.js";
import { Actor } from "#shared/types/Actor.js";

export interface SendMessageCommand {
  conversationId: string;
  text: string;
  attachments?: MediaAttachment[];
}

export interface MarkConversationReadCommand {
  conversationId: string;
  messageId: string | null;
}

export interface TypingCommandResult {
  conversationId: string;
  eventType: "typing:start" | "typing:stop";
  payload: Record<string, string>;
}

export class ChatWsCommandHandler {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly messageService: MessageService,
    private readonly readStateService: ReadStateService
  ) {}

  async joinConversation(actor: Actor, conversationId: string): Promise<{ conversationId: string }> {
    await this.conversationService.assertConversationReadable(conversationId, actor);
    return { conversationId };
  }

  async sendMessage(actor: Actor, command: SendMessageCommand) {
    return this.messageService.sendMessage(actor, command);
  }

  async markConversationRead(actor: Actor, command: MarkConversationReadCommand) {
    return this.readStateService.markConversationRead(
      actor,
      command.conversationId,
      command.messageId
    );
  }

  async startTyping(actor: Actor, conversationId: string): Promise<TypingCommandResult> {
    return this.buildTypingCommandResult(actor, conversationId, "typing:start");
  }

  async stopTyping(actor: Actor, conversationId: string): Promise<TypingCommandResult> {
    return this.buildTypingCommandResult(actor, conversationId, "typing:stop");
  }

  private async buildTypingCommandResult(
    actor: Actor,
    conversationId: string,
    eventType: "typing:start" | "typing:stop"
  ): Promise<TypingCommandResult> {
    await this.conversationService.assertConversationWritable(conversationId, actor);

    return {
      conversationId,
      eventType,
      payload: createTypingEvent(actor, conversationId, eventType)
    };
  }
}
