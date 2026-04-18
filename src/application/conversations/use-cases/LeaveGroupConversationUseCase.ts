import { GroupMembershipMutationResult } from "#domain/conversations/contracts/ConversationDtos.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class LeaveGroupConversationUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(actor: Actor, conversationId: string): Promise<GroupMembershipMutationResult> {
    return this.conversationService.leaveGroupConversation(actor, conversationId);
  }
}
