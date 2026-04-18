import dotenv from "dotenv";

dotenv.config();

function read(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(`Missing environment variable: ${name}`);
  }

  return value;
}

function readNumber(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  const parsed = Number(raw);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid numeric environment variable: ${name}`);
  }

  return parsed;
}

function readBoolean(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (!raw) {
    return fallback;
  }

  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  host: read("HOST", "127.0.0.1"),
  port: readNumber("PORT", 4100),
  graphqlPath: read("GRAPHQL_PATH", "/graphql"),
  wsPath: read("WS_PATH", "/ws"),
  mongoUri: read("MONGODB_URI", "mongodb://localhost:27017/backend-chat-microservice"),
  redisEnabled: readBoolean("REDIS_ENABLED", false),
  redisUrl: read("REDIS_URL", "redis://localhost:6379"),
  redisChannelPrefix: read("REDIS_CHANNEL_PREFIX", "backend-chat-microservice"),
  logLevel: read("LOG_LEVEL", "debug"),
  authMode: read("AUTH_MODE", "stub"),
  jwtSecret: read("JWT_SECRET", "change-me"),
  jwtAudience: read("JWT_AUDIENCE", "youzayou-client"),
  jwtIssuer: read("JWT_ISSUER", "youzayoubackend-main"),
  jwtPublicKey: process.env.JWT_PUBLIC_KEY ?? "",
  legacyCoreBaseUrl: process.env.LEGACY_CORE_BASE_URL,
  legacyCoreAuthToken: process.env.LEGACY_CORE_AUTH_TOKEN,
  legacyCoreTimeoutMs: readNumber("LEGACY_CORE_TIMEOUT_MS", 3000),
  legacyCoreStrictSocialChecks: readBoolean("LEGACY_CORE_STRICT_SOCIAL_CHECKS", false),
  legacyCoreStrictProfileLookup: readBoolean("LEGACY_CORE_STRICT_PROFILE_LOOKUP", false),
  legacyCoreStrictMediaLookup: readBoolean("LEGACY_CORE_STRICT_MEDIA_LOOKUP", false),
  legacyCoreStrictSessionValidation: readBoolean("LEGACY_CORE_STRICT_SESSION_VALIDATION", false),
  rabbitMqEnabled: readBoolean("RABBITMQ_ENABLED", false),
  rabbitMqUrl: process.env.RABBITMQ_URL ?? "",
  rabbitMqExchange: read("RABBITMQ_EXCHANGE", "chat.events"),
  rabbitMqExchangeType: read("RABBITMQ_EXCHANGE_TYPE", "topic") as "direct" | "fanout" | "headers" | "topic",
  rabbitMqRoutingKeyPrefix: process.env.RABBITMQ_ROUTING_KEY_PREFIX ?? "",
  rabbitMqDurable: readBoolean("RABBITMQ_DURABLE", true),
  grpcEnabled: readBoolean("GRPC_ENABLED", false),
  grpcTarget: process.env.GRPC_TARGET ?? "",
  grpcProtoPath: process.env.GRPC_PROTO_PATH ?? "",
  grpcPackageName: process.env.GRPC_PACKAGE_NAME ?? "",
  grpcServiceName: process.env.GRPC_SERVICE_NAME ?? "",
  grpcMethodName: read("GRPC_METHOD_NAME", "NotifyChatEvent")
};
