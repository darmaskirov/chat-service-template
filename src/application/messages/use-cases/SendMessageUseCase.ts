import { Message } from "#domain/messages/entities/Message.js";
import { MessageService, SendMessageInput } from "#domain/messages/services/MessageService.js";
import { Actor } from "#shared/types/Actor.js";

export class SendMessageUseCase {
  constructor(private readonly messageService: MessageService) {}

  async execute(actor: Actor, input: SendMessageInput): Promise<Message> {
    return this.messageService.sendMessage(actor, input);
  }
}
