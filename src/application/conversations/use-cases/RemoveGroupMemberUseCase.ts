import { GroupMembershipMutationResult } from "#domain/conversations/contracts/ConversationDtos.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { Actor } from "#shared/types/Actor.js";

export class RemoveGroupMemberUseCase {
  constructor(private readonly conversationService: ConversationService) {}

  async execute(
    actor: Actor,
    conversationId: string,
    targetUserId: string
  ): Promise<GroupMembershipMutationResult> {
    return this.conversationService.removeGroupMember(actor, conversationId, targetUserId);
  }
}
