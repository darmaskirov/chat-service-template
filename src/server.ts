
import { createApplication } from "./app.js";
import { env } from "./config/env.js";

import { Logger } from "#infra/logger/Logger.js";

const logger = new Logger("Server");

async function bootstrap(): Promise<void> {
  const runtime = await createApplication();
  const { httpServer } = runtime;

  const shutdown = async (): Promise<void> => {
    await new Promise<void>((resolve, reject) => {
      httpServer.close((error) => {
        if (error) {
          reject(error);
          return;
        }

        resolve();
      });
    });
    await runtime.shutdown();
  };

  process.on("SIGINT", () => {
    void shutdown().finally(() => process.exit(0));
  });
  process.on("SIGTERM", () => {
    void shutdown().finally(() => process.exit(0));
  });

  httpServer.listen(env.port, env.host, () => {
    logger.info(
      `backend-chat-microservice listening on http://${env.host}:${env.port} (GraphQL: ${env.graphqlPath}, WS: ${env.wsPath})`
    );
  });
}

bootstrap().catch((error) => {
  logger.error("Failed to bootstrap backend-chat-microservice", error);
  process.exit(1);
});
