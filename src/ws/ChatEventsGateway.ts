import http from "http";

import { BaseError } from "@yzay-network/common/errors";
import WebSocket, { WebSocketServer } from "ws";

import { ConversationRoomRegistry } from "./ConversationRoomRegistry.js";
import { wsEventNames } from "./eventNames.js";
import { EventSerializer } from "./EventSerializer.js";
import { RedisRoomEventBridge } from "./RedisRoomEventBridge.js";
import { SocketAuthMiddleware } from "./SocketAuthMiddleware.js";

import { SendMessageUseCase } from "#application/messages/use-cases/SendMessageUseCase.js";
import { MarkConversationReadUseCase } from "#application/read-state/use-cases/MarkConversationReadUseCase.js";
import { ConversationService } from "#domain/conversations/services/ConversationService.js";
import { TypingService } from "#domain/typing/services/TypingService.js";
import { EventBus } from "#infra/integrations/events/EventBus.js";
import { MediaAttachment } from "#infra/integrations/media/MediaAdapter.js";
import { Logger } from "#infra/logger/Logger.js";
import { Actor } from "#shared/types/Actor.js";

interface AuthenticatedSocket extends WebSocket {
  actor?: Actor;
}

export class ChatEventsGateway {
  private readonly logger = new Logger("ChatEventsGateway");
  private readonly wsServer: WebSocketServer;

  constructor(
    server: http.Server,
    private readonly wsPath: string,
    private readonly socketAuthMiddleware: SocketAuthMiddleware,
    private readonly roomRegistry: ConversationRoomRegistry,
    private readonly serializer: EventSerializer,
    private readonly sendMessageUseCase: SendMessageUseCase,
    private readonly markConversationReadUseCase: MarkConversationReadUseCase,
    private readonly typingService: TypingService,
    private readonly conversationService: ConversationService,
    private readonly eventBus: EventBus,
    private readonly distributedRoomEvents?: RedisRoomEventBridge
  ) {
    this.wsServer = new WebSocketServer({ noServer: true });

    server.on("upgrade", (request, socket, head) => {
      if (request.url !== this.wsPath) {
        socket.destroy();
        return;
      }

      this.wsServer.handleUpgrade(request, socket, head, (ws) => {
        this.wsServer.emit("connection", ws, request);
      });
    });

    this.wsServer.on("connection", (socket) => this.onConnection(socket as AuthenticatedSocket));
    this.registerDomainEventSubscribers();
  }

  private registerDomainEventSubscribers(): void {
    this.eventBus.subscribe("chat.message.created", (event) => {
      const payload = event.payload as { conversationId: string; message: unknown };
      void this.broadcastConversationEvent(payload.conversationId, "message:new", payload);
    });

    this.eventBus.subscribe("chat.read_state.updated", (event) => {
      const payload = event.payload as { conversationId: string; userId: string; lastReadMessageId: string | null };
      void this.broadcastConversationEvent(payload.conversationId, "conversation:read", payload);
    });
  }

  private onConnection(socket: AuthenticatedSocket): void {
    socket.on("message", async (raw) => {
      try {
        const message = JSON.parse(raw.toString()) as {
          type: string;
          payload?: Record<string, unknown>;
        };

        await this.handleMessage(socket, message);
      } catch (error) {
        this.logger.warn("WS request failed", error);
        socket.send(this.serializeWsError(error));
      }
    });

    socket.on("close", () => {
      this.roomRegistry.leaveAll(socket);
    });
  }

  private async handleMessage(
    socket: AuthenticatedSocket,
    message: { type: string; payload?: Record<string, unknown> }
  ): Promise<void> {
    switch (message.type) {
      case wsEventNames.auth: {
        const actor = await this.socketAuthMiddleware.authenticate({
          token: typeof message.payload?.token === "string" ? message.payload.token : undefined
        });
        socket.actor = actor ?? undefined;
        socket.send(
          this.serializer.serialize("auth:result", {
            authenticated: Boolean(actor),
            actor: actor ?? null
          })
        );
        return;
      }

      case wsEventNames.conversationJoin: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        await this.conversationService.assertConversationReadable(conversationId, actor);
        this.roomRegistry.join(conversationId, socket);
        socket.send(this.serializer.serialize("conversation:joined", { conversationId }));
        return;
      }

      case wsEventNames.messageSend: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        const text = this.readOptionalString(message.payload, "text") ?? "";
        const attachments = this.readAttachments(message.payload);
        const sent = await this.sendMessageUseCase.execute(actor, {
          conversationId,
          text,
          attachments
        });
        socket.send(this.serializer.serialize("message:accepted", sent));
        return;
      }

      case wsEventNames.conversationRead: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        const messageId = this.readOptionalString(message.payload, "messageId") ?? null;
        const state = await this.markConversationReadUseCase.execute(actor, conversationId, messageId);
        socket.send(this.serializer.serialize("conversation:read:accepted", state));
        return;
      }

      case wsEventNames.typingStart: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        await this.conversationService.assertConversationWritable(conversationId, actor);
        await this.broadcastConversationEvent(
          conversationId,
          "typing:start",
          this.typingService.start(actor, conversationId)
        );
        return;
      }

      case wsEventNames.typingStop: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        await this.conversationService.assertConversationWritable(conversationId, actor);
        await this.broadcastConversationEvent(
          conversationId,
          "typing:stop",
          this.typingService.stop(actor, conversationId)
        );
        return;
      }

      default:
        socket.send(
          this.serializer.serialize("error", {
            code: "UNKNOWN_EVENT",
            message: `Unknown event: ${message.type}`
          })
        );
    }
  }

  private requireActor(socket: AuthenticatedSocket): Actor {
    if (!socket.actor) {
      throw new Error("Socket is not authenticated");
    }

    return socket.actor;
  }

  private readRequiredString(payload: Record<string, unknown> | undefined, field: string): string {
    const value = payload?.[field];
    if (typeof value !== "string" || !value.trim()) {
      throw new Error(`Missing required field: ${field}`);
    }

    return value;
  }

  private readOptionalString(payload: Record<string, unknown> | undefined, field: string): string | undefined {
    const value = payload?.[field];
    return typeof value === "string" ? value : undefined;
  }

  private readAttachments(payload: Record<string, unknown> | undefined): MediaAttachment[] | undefined {
    const rawAttachments = payload?.attachments;
    if (!Array.isArray(rawAttachments)) {
      return undefined;
    }

    return rawAttachments
      .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
      .map((attachment) => ({
        id: typeof attachment.id === "string" ? attachment.id : "",
        type: typeof attachment.type === "string" ? attachment.type : "",
        url: typeof attachment.url === "string" ? attachment.url : undefined,
        mimeType: typeof attachment.mimeType === "string" ? attachment.mimeType : undefined,
        fileName: typeof attachment.fileName === "string" ? attachment.fileName : undefined,
        size: typeof attachment.size === "number" ? attachment.size : undefined,
        thumbnailUrl:
          typeof attachment.thumbnailUrl === "string" ? attachment.thumbnailUrl : undefined
      }));
  }

  private async broadcastConversationEvent<TPayload>(
    conversationId: string,
    eventType: string,
    payload: TPayload
  ): Promise<void> {
    this.roomRegistry.broadcast(
      conversationId,
      this.serializer.serialize(eventType, payload)
    );

    try {
      await this.distributedRoomEvents?.publish({
        conversationId,
        type: eventType,
        payload
      });
    } catch (error) {
      this.logger.warn("Distributed room event publish failed", {
        eventType,
        conversationId,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }

  private serializeWsError(error: unknown): string {
    if (error instanceof BaseError) {
      const code =
        typeof error.options.code === "string" ? error.options.code : "WS_ERROR";
      return this.serializer.serialize("error", {
        code,
        message: error.message
      });
    }

    if (error instanceof Error) {
      return this.serializer.serialize("error", {
        code: "WS_ERROR",
        message: error.message
      });
    }

    return this.serializer.serialize("error", {
      code: "WS_ERROR",
      message: "Unexpected websocket error"
    });
  }
}
