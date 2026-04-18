import { GraphQLContext } from "../context/GraphQLContext.js";

import { AuthenticationError } from "#shared/errors/AuthenticationError.js";

function requireActor(context: GraphQLContext) {
  if (!context.actor) {
    throw new AuthenticationError();
  }

  return context.actor;
}

export const resolvers = {
  Query: {
    conversations: async (_: unknown, __: unknown, context: GraphQLContext) => {
      const actor = requireActor(context);
      return context.services.listConversations.execute(actor);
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
      return context.services.listMessages.execute(actor, args.conversationId, args.cursor, args.limit);
    },
    messageReactions: async (
      _: unknown,
      args: { messageId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.listMessageReactions.execute(actor, args.messageId);
    }
  },
  Mutation: {
    createDirectConversation: async (
      _: unknown,
      args: { participantId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      const created = await context.services.createDirectConversation.execute(actor, args.participantId);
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
      const created = await context.services.createGroupConversation.execute(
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
      const updated = await context.services.updateGroupConversation.execute(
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
      return context.services.deleteConversation.execute(actor, args.conversationId);
    },
    transitionConversationToPublication: async (
      _: unknown,
      args: { input: { conversationId: string; publicationId: string } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      const updated = await context.services.transitionConversationToPublication.execute(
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
      return context.services.leaveGroupConversation.execute(actor, args.conversationId);
    },
    removeGroupMember: async (
      _: unknown,
      args: { conversationId: string; targetUserId: string },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.removeGroupMember.execute(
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
      return context.services.addMessageReaction.execute(actor, args.input.messageId, args.input.emoji);
    },
    removeMessageReaction: async (
      _: unknown,
      args: { input: { messageId: string; emoji: string } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.removeMessageReaction.execute(actor, args.input.messageId, args.input.emoji);
    },
    createMessageAttachmentUpload: async (
      _: unknown,
      args: { input: { type: string; fileName: string; mimeType: string; size: number } },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.createMessageAttachmentUpload.execute(actor, args.input);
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
      return context.services.sendMessage.execute(actor, args.input);
    },
    markConversationRead: async (
      _: unknown,
      args: { conversationId: string; messageId?: string | null },
      context: GraphQLContext
    ) => {
      const actor = requireActor(context);
      return context.services.markConversationRead.execute(
        actor,
        args.conversationId,
        args.messageId ?? null
      );
    }
  }
};
