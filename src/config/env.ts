import * as dotenv from "dotenv";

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
  mongoUri: read("MONGODB_URI", "mongodb://localhost:27017/chat_service_template"),
  redisEnabled: readBoolean("REDIS_ENABLED", false),
  redisUrl: read("REDIS_URL", "redis://localhost:6379"),
  redisChannelPrefix: read("REDIS_CHANNEL_PREFIX", "chat-service-template"),
  logLevel: read("LOG_LEVEL", "debug"),
  jwtSecret: read("JWT_SECRET", "change-me"),
  jwtAudience: read("JWT_AUDIENCE", "chat-template-client"),
  jwtIssuer: read("JWT_ISSUER", "chat-template-service")
};
