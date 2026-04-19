import { UnauthorizedError } from "@yzay-network/common/errors";

import { GraphQLContext } from "../context/GraphQLContext.js";

function requireActor(context: GraphQLContext) {
  if (!context.actor) {
    throw new UnauthorizedError();
  }

  return context.actor;
}

export const resolvers = {
  Query: {
    conversations: async (_: unknown, __: unknown, context: GraphQLContext) => {
      const actor = requireActor(context);
      return context.services.conversationService.listForActor(actor);
    },
    conversation: async (_: unknown, args: { id: string }, context: GraphQLContext) => {
      const actor = requireActor(context);
      return context.services.conversationService.getConversation(args.id, actor);
    },
    messages: async (
      _: unknown,
      args: { conversationId: string; cursor?: string; limit?: number },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.messageService.listMessages(
        actor,
        args.conversationId,
        args.cursor,
        args.limit
      );
    },
    messageReactions: async (
      _: unknown,
      args: { messageId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.reactionService.listByMessage(actor, args.messageId);
    }
  },
  Mutation: {
    createDirectConversation: async (
      _: unknown,
      args: { participantId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      const created = await context.services.conversationService.createDirectConversation(
        actor,
        args.participantId
      );
      return context.services.conversationService.getConversationMutationView(
        (created as { id: string }).id,
        actor
      );
    },
    createGroupConversation: async (
      _: unknown,
      args: { input: { title: string; memberUserIds?: string[]; memberIds?: string[] } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      const memberIds = args.input.memberUserIds ?? args.input.memberIds ?? [];
      const created = await context.services.conversationService.createGroupConversation(
        actor,
        args.input.title,
        memberIds
      );
      return context.services.conversationService.getConversationMutationView(
        (created as { id: string }).id,
        actor
      );
    },
    updateGroupConversation: async (
      _: unknown,
      args: { input: { conversationId: string; title: string } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      const updated = await context.services.conversationService.updateGroupConversation(
        actor,
        args.input.conversationId,
        args.input.title
      );
      return context.services.conversationService.getConversationMutationView(
        (updated as { id: string }).id,
        actor
      );
    },
    deleteConversation: async (
      _: unknown,
      args: { conversationId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.conversationService.deleteConversation(actor, args.conversationId);
    },
    transitionConversationToPublication: async (
      _: unknown,
      args: { input: { conversationId: string; publicationId: string } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      const updated = await context.services.conversationService.transitionConversationToPublication(
        actor,
        args.input.conversationId,
        args.input.publicationId
      );
      return context.services.conversationService.getConversationMutationView(
        (updated as { id: string }).id,
        actor
      );
    },
    leaveGroupConversation: async (
      _: unknown,
      args: { conversationId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.conversationService.leaveGroupConversation(actor, args.conversationId);
    },
    removeGroupMember: async (
      _: unknown,
      args: { conversationId: string; targetUserId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.conversationService.removeGroupMember(
        actor,
        args.conversationId,
        args.targetUserId
      );
    },
    addMessageReaction: async (
      _: unknown,
      args: { input: { messageId: string; emoji: string } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.reactionService.addReaction(actor, args.input.messageId, args.input.emoji);
    },
    removeMessageReaction: async (
      _: unknown,
      args: { input: { messageId: string; emoji: string } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.reactionService.removeReaction(
        actor,
        args.input.messageId,
        args.input.emoji
      );
    },
    createMessageAttachmentUpload: async (
      _: unknown,
      args: { input: { type: string; fileName: string; mimeType: string; size: number } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.createMessageAttachmentUpload.createUploadTicket(actor, args.input);
    },
    sendMessage: async (
      _: unknown,
      args: {
        input: {
          conversationId: string;
          text: string;
          attachments?: {
            id: string;
            type: string;
            url?: string;
            mimeType?: string;
            fileName?: string;
            size?: number;
            thumbnailUrl?: string;
          }[];
        };
      },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.messageService.sendMessage(actor, args.input);
    },
    markConversationRead: async (
      _: unknown,
      args: { conversationId: string; messageId?: string | null },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.readStateService.markConversationRead(
        actor,
        args.conversationId,
        args.messageId ?? null
      );
    }
  }
};
