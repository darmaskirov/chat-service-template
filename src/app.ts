import http from "http";

import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { expressMiddleware } from "@as-integrations/express5";
import { apolloErrorsAdapter } from "@yzay-network/common/errors";
import cors from "cors";
import express from "express";
import type { GraphQLFormattedError } from "graphql";

import { CreateDirectConversationUseCase } from "#application/conversations/use-cases/CreateDirectConversationUseCase.js";
import { CreateGroupConversationUseCase } from "#application/conversations/use-cases/CreateGroupConversationUseCase.js";
import { DeleteConversationUseCase } from "#application/conversations/use-cases/DeleteConversationUseCase.js";
import { LeaveGroupConversationUseCase } from "#application/conversations/use-cases/LeaveGroupConversationUseCase.js";
import { ListConversationsUseCase } from "#application/conversations/use-cases/ListConversationsUseCase.js";
import { RemoveGroupMemberUseCase } from "#application/conversations/use-cases/RemoveGroupMemberUseCase.js";
import { TransitionConversationToPublicationUseCase } from "#application/conversations/use-cases/TransitionConversationToPublicationUseCase.js";
import { UpdateGroupConversationUseCase } from "#application/conversations/use-cases/UpdateGroupConversationUseCase.js";
import { AddMessageReactionUseCase } from "#application/messages/use-cases/AddMessageReactionUseCase.js";
import { CreateMessageAttachmentUploadUseCase } from "#application/messages/use-cases/CreateMessageAttachmentUploadUseCase.js";
import { ListMessageReactionsUseCase } from "#application/messages/use-cases/ListMessageReactionsUseCase.js";
import { ListMessagesUseCase } from "#application/messages/use-cases/ListMessagesUseCase.js";
import { RemoveMessageReactionUseCase } from "#application/messages/use-cases/RemoveMessageReactionUseCase.js";
import { SendMessageUseCase } from "#application/messages/use-cases/SendMessageUseCase.js";
import { MarkConversationReadUseCase } from "#application/read-state/use-cases/MarkConversationReadUseCase.js";
import { env } from "#config/env.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { MessageService } from "#domain/messages/services/MessageService.js";
import { ReactionService } from "#domain/messages/services/ReactionService.js";
import { ReadStateService } from "#domain/read-state/services/ReadStateService.js";
import { TypingService } from "#domain/typing/services/TypingService.js";
import { GraphQLContextFactory } from "#graphql/context/GraphQLContext.js";
import { resolvers } from "#graphql/resolvers/index.js";
import { typeDefs } from "#graphql/schema/index.js";
import {
  MongoConversationMemberRepository,
  MongoConversationRepository,
  MongoMessageRepository,
  MongoMessageReactionRepository,
  MongoReadStateRepository
} from "#infra/db/MongoChatRepositories.js";
import { MongoChatTransactionManager } from "#infra/db/MongoChatTransactionManager.js";
import { MongoConnection } from "#infra/db/MongoConnection.js";
import { RedisPubSubClient } from "#infra/redis/RedisPubSubClient.js";
import { JwtIdentityAdapter } from "#integrations/auth/IdentityAdapter.jwt.js";
import { InMemoryEventBusStub } from "#integrations/events/EventBus.stub.js";
import { LegacyCoreClient } from "#integrations/legacy/LegacyCoreClient.js";
import { LegacyMediaAdapter } from "#integrations/media/MediaAdapter.legacy.js";
import { AmqpRabbitMqPublisher } from "#integrations/messaging/RabbitMqPublisher.amqp.js";
import { DisabledRabbitMqPublisher } from "#integrations/messaging/RabbitMqPublisher.disabled.js";
import { LegacyNotificationAdapter } from "#integrations/notifications/NotificationAdapter.legacy.js";
import { LegacyPublicationAdapter } from "#integrations/publications/PublicationAdapter.legacy.js";
import { ProtoGrpcBridge } from "#integrations/rpc/GrpcBridge.client.js";
import { DisabledGrpcBridge } from "#integrations/rpc/GrpcBridge.disabled.js";
import { LegacySocialGraphAdapter } from "#integrations/social/SocialGraphAdapter.legacy.js";
import { LegacyUserProfileAdapter } from "#integrations/users/UserProfileAdapter.legacy.js";
import { ChatEventsGateway } from "#ws/ChatEventsGateway.js";
import { ConversationRoomRegistry } from "#ws/ConversationRoomRegistry.js";
import { EventSerializer } from "#ws/EventSerializer.js";
import { RedisRoomEventBridge } from "#ws/RedisRoomEventBridge.js";
import { SocketAuthMiddleware } from "#ws/SocketAuthMiddleware.js";

export type ApplicationConfig = typeof env;

export interface ApplicationRuntime {
  app: express.Express;
  httpServer: http.Server;
  apolloServer: ApolloServer<GraphQLContextValue>;
  shutdown(): Promise<void>;
}

type GraphQLContextValue = Awaited<
  ReturnType<GraphQLContextFactory["create"]>
>;

export async function createApplication(
  overrides: Partial<ApplicationConfig> = {}
): Promise<ApplicationRuntime> {
  const appEnv: ApplicationConfig = {
    ...env,
    ...overrides
  };
  const app = express();
  const httpServer = http.createServer(app);

  app.use(cors());
  app.use(express.json());

  const mongo = new MongoConnection(appEnv.mongoUri);
  const redis = new RedisPubSubClient(appEnv.redisUrl, appEnv.redisEnabled);
  await mongo.connect();
  await redis.connect();

  const conversationRepository = new MongoConversationRepository(mongo.connection);
  const conversationMemberRepository = new MongoConversationMemberRepository(mongo.connection);
  const messageRepository = new MongoMessageRepository(mongo.connection);
  const messageReactionRepository = new MongoMessageReactionRepository(mongo.connection);
  const readStateRepository = new MongoReadStateRepository(mongo.connection);
  const transactionManager = new MongoChatTransactionManager(mongo.connection);

  const legacyCoreClient = new LegacyCoreClient({
    baseUrl: appEnv.legacyCoreBaseUrl,
    authToken: appEnv.legacyCoreAuthToken,
    timeoutMs: appEnv.legacyCoreTimeoutMs,
    strictSocialChecks: appEnv.legacyCoreStrictSocialChecks,
    strictProfileLookup: appEnv.legacyCoreStrictProfileLookup,
    strictMediaLookup: appEnv.legacyCoreStrictMediaLookup,
    strictSessionValidation: appEnv.legacyCoreStrictSessionValidation
  });
  const identityAdapter = new JwtIdentityAdapter(
    appEnv.jwtSecret,
    appEnv.jwtIssuer,
    appEnv.jwtAudience,
    legacyCoreClient
  );
  const userProfileAdapter = new LegacyUserProfileAdapter(legacyCoreClient);
  const socialGraphAdapter = new LegacySocialGraphAdapter(legacyCoreClient);
  const publicationAdapter = new LegacyPublicationAdapter(legacyCoreClient);
  const notificationAdapter = new LegacyNotificationAdapter(legacyCoreClient);
  const mediaAdapter = new LegacyMediaAdapter(legacyCoreClient);
  const eventBus = new InMemoryEventBusStub();
  const rabbitMqPublisher =
    appEnv.rabbitMqEnabled && appEnv.rabbitMqUrl
      ? new AmqpRabbitMqPublisher({
          url: appEnv.rabbitMqUrl,
          exchange: appEnv.rabbitMqExchange,
          exchangeType: appEnv.rabbitMqExchangeType,
          routingKeyPrefix: appEnv.rabbitMqRoutingKeyPrefix || undefined,
          durable: appEnv.rabbitMqDurable
        })
      : new DisabledRabbitMqPublisher();
  const grpcBridge =
    appEnv.grpcEnabled &&
    appEnv.grpcTarget &&
    appEnv.grpcProtoPath &&
    appEnv.grpcPackageName &&
    appEnv.grpcServiceName
      ? new ProtoGrpcBridge({
          target: appEnv.grpcTarget,
          protoPath: appEnv.grpcProtoPath,
          packageName: appEnv.grpcPackageName,
          serviceName: appEnv.grpcServiceName,
          methodName: appEnv.grpcMethodName
        })
      : new DisabledGrpcBridge();
  const roomRegistry = new ConversationRoomRegistry();
  const serializer = new EventSerializer();
  const distributedRoomEvents = new RedisRoomEventBridge(
    redis,
    `${appEnv.host}:${appEnv.port}:${process.pid}`,
    appEnv.redisChannelPrefix,
    roomRegistry,
    serializer
  );
  await distributedRoomEvents.start();

  const conversationService = new ConversationService(
    conversationRepository,
    conversationMemberRepository,
    readStateRepository,
    messageRepository,
    socialGraphAdapter,
    userProfileAdapter,
    publicationAdapter
  );

  const messageService = new MessageService(
    conversationRepository,
    conversationMemberRepository,
    messageRepository,
    readStateRepository,
    conversationService,
    mediaAdapter,
    socialGraphAdapter,
    notificationAdapter,
    eventBus,
    transactionManager
  );
  const reactionService = new ReactionService(
    messageRepository,
    messageReactionRepository,
    conversationService,
    notificationAdapter,
    eventBus
  );

  const readStateService = new ReadStateService(
    conversationMemberRepository,
    readStateRepository,
    messageRepository,
    conversationService,
    eventBus,
    transactionManager
  );

  const typingService = new TypingService();
  const listConversations = new ListConversationsUseCase(conversationService);
  const createDirectConversation = new CreateDirectConversationUseCase(conversationService);
  const createGroupConversation = new CreateGroupConversationUseCase(conversationService);
  const updateGroupConversation = new UpdateGroupConversationUseCase(conversationService);
  const deleteConversation = new DeleteConversationUseCase(conversationService);
  const transitionConversationToPublication = new TransitionConversationToPublicationUseCase(conversationService);
  const leaveGroupConversation = new LeaveGroupConversationUseCase(conversationService);
  const removeGroupMember = new RemoveGroupMemberUseCase(conversationService);
  const listMessages = new ListMessagesUseCase(messageService);
  const listMessageReactions = new ListMessageReactionsUseCase(reactionService);
  const addMessageReaction = new AddMessageReactionUseCase(reactionService);
  const removeMessageReaction = new RemoveMessageReactionUseCase(reactionService);
  const createMessageAttachmentUpload = new CreateMessageAttachmentUploadUseCase(mediaAdapter);
  const sendMessage = new SendMessageUseCase(messageService);
  const markConversationRead = new MarkConversationReadUseCase(readStateService);

  const contextFactory = new GraphQLContextFactory(identityAdapter, {
    listConversations,
    createDirectConversation,
    createGroupConversation,
    updateGroupConversation,
    deleteConversation,
    transitionConversationToPublication,
    leaveGroupConversation,
    removeGroupMember,
    listMessages,
    listMessageReactions,
    addMessageReaction,
    removeMessageReaction,
    createMessageAttachmentUpload,
    sendMessage,
    markConversationRead,
    conversationService
  });

  for (const eventName of [
    "chat.message.created",
    "chat.message.reaction.created",
    "chat.message.reaction.removed",
    "chat.read_state.updated"
  ]) {
    eventBus.subscribe(eventName, async (event: { name: string; payload: unknown }) => {
      await rabbitMqPublisher.publish(event.name, event.payload);
      await grpcBridge.notify(event.name, event.payload);
    });
  }

  const apolloServer = new ApolloServer({
    typeDefs,
    resolvers,
    plugins: [ApolloServerPluginDrainHttpServer({ httpServer })],
    formatError: (
      formattedError: GraphQLFormattedError,
      error: unknown
    ): GraphQLFormattedError => {
      const adapted = apolloErrorsAdapter(formattedError, error);

      return {
        message: adapted.message,
        path: adapted.path,
        locations: adapted.locations,
        extensions: adapted.extensions
      };
    },
  });

  await apolloServer.start();
  app.use(
    appEnv.graphqlPath,
    cors(),
    express.json(),
    expressMiddleware(apolloServer, {
      context: async ({ req }) =>
        contextFactory.create(req as { headers: { authorization?: string | string[] } })
    })
  );

  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "yzay-network-chats",
      graphqlPath: appEnv.graphqlPath,
      wsPath: appEnv.wsPath
    });
  });

  new ChatEventsGateway(
    httpServer,
    appEnv.wsPath,
    new SocketAuthMiddleware(identityAdapter),
    roomRegistry,
    serializer,
    sendMessage,
    markConversationRead,
    typingService,
    conversationService,
    eventBus,
    distributedRoomEvents
  );

  return {
    app,
    httpServer,
    apolloServer,
    async shutdown(): Promise<void> {
      await rabbitMqPublisher.shutdown?.();
      await grpcBridge.shutdown?.();
      await redis.disconnect();
      await mongo.disconnect();
    }
  };
}
