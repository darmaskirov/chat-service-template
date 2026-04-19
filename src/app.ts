import http from "http";

import { ApolloServer } from "@apollo/server";
import { ApolloServerPluginDrainHttpServer } from "@apollo/server/plugin/drainHttpServer";
import { expressMiddleware } from "@as-integrations/express5";
import { apolloErrorsAdapter } from "@yzay-network/common/errors";
import cors from "cors";
import express from "express";
import type { GraphQLFormattedError } from "graphql";

import { env } from "#config/env.js";
import { GraphQLContextFactory } from "#graphql/context/GraphQLContext.js";
import { resolvers } from "#graphql/resolvers/index.js";
import { typeDefs } from "#graphql/schema/index.js";
import { createServiceGraph } from "#infra/bootstrap/createServiceGraph.js";
import { MongoConnection } from "#infra/db/MongoConnection.js";
import { RedisPubSubClient } from "#infra/redis/RedisPubSubClient.js";
import { JwtIdentityAdapter } from "#integrations/auth/IdentityAdapter.jwt.js";
import { InMemoryEventBusStub } from "#integrations/events/EventBus.stub.js";
import { AmqpRabbitMqPublisher } from "#integrations/messaging/RabbitMqPublisher.amqp.js";
import { DisabledRabbitMqPublisher } from "#integrations/messaging/RabbitMqPublisher.disabled.js";
import { ProtoGrpcBridge } from "#integrations/rpc/GrpcBridge.client.js";
import { DisabledGrpcBridge } from "#integrations/rpc/GrpcBridge.disabled.js";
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
  const eventBus = new InMemoryEventBusStub();
  const {
    conversationService,
    messageService,
    reactionService,
    readStateService,
    mediaAdapter,
    legacyCoreClient
  } = createServiceGraph(appEnv, mongo, eventBus);
  const authenticatedIdentityAdapter = new JwtIdentityAdapter(
    appEnv.jwtSecret,
    appEnv.jwtIssuer,
    appEnv.jwtAudience,
    legacyCoreClient
  );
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

  const contextFactory = new GraphQLContextFactory(authenticatedIdentityAdapter, {
    conversationService,
    messageService,
    reactionService,
    createMessageAttachmentUpload: {
      createUploadTicket: (actor, input) =>
        mediaAdapter.createUploadTicket(actor.userId, input)
    },
    readStateService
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
    new SocketAuthMiddleware(authenticatedIdentityAdapter),
    roomRegistry,
    serializer,
    messageService,
    readStateService,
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
