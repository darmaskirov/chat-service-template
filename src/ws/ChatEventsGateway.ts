import * as http from "http";

import { BaseError } from "#shared/errors/index.js";
import WebSocket, { WebSocketServer } from "ws";

import { ChatWsCommandHandler } from "#application/ws/ChatWsCommandHandler.js";
import { ConversationRoomRegistry } from "./ConversationRoomRegistry.js";
import { wsEventNames } from "./eventNames.js";
import { EventSerializer } from "./EventSerializer.js";
import { SocketAuthMiddleware } from "./SocketAuthMiddleware.js";

import { MediaAttachment } from "#domain/ports/MediaAdapter.js";
import { Logger } from "#infra/logger/Logger.js";
import { Actor } from "#shared/types/Actor.js";
import { ChatEventBroadcaster } from "#ws/ChatEventBroadcaster.js";

export class ChatEventsGateway {
  private static readonly AUTH_TIMEOUT_MS = 10_000;

  private readonly logger = new Logger("ChatEventsGateway");
  private readonly actors = new WeakMap<WebSocket, Actor>();
  private readonly authTimeouts = new Map<WebSocket, ReturnType<typeof setTimeout>>();
  private readonly wsServer: WebSocketServer;

  constructor(
    server: http.Server,
    private readonly wsPath: string,
    private readonly socketAuthMiddleware: SocketAuthMiddleware,
    private readonly roomRegistry: ConversationRoomRegistry,
    private readonly serializer: EventSerializer,
    private readonly wsCommandHandler: ChatWsCommandHandler,
    private readonly broadcaster: ChatEventBroadcaster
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

    this.wsServer.on("connection", (socket) => this.onConnection(socket));
  }

  private onConnection(socket: WebSocket): void {
    const authTimeout = setTimeout(() => {
      if (!this.actors.has(socket)) {
        socket.close(4401, "Authentication timeout");
      }
    }, ChatEventsGateway.AUTH_TIMEOUT_MS);
    this.authTimeouts.set(socket, authTimeout);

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
      clearTimeout(authTimeout);
      this.authTimeouts.delete(socket);
      this.actors.delete(socket);
      this.roomRegistry.leaveAll(socket);
    });
  }

  private async handleMessage(
    socket: WebSocket,
    message: { type: string; payload?: Record<string, unknown> }
  ): Promise<void> {
    switch (message.type) {
      case wsEventNames.auth: {
        const actor = await this.socketAuthMiddleware.authenticate({
          token: typeof message.payload?.token === "string" ? message.payload.token : undefined
        });
        if (actor) {
          this.actors.set(socket, actor);
          clearTimeout(this.authTimeouts.get(socket));
          this.authTimeouts.delete(socket);
        }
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
        const joined = await this.wsCommandHandler.joinConversation(actor, conversationId);
        this.roomRegistry.join(conversationId, socket);
        socket.send(this.serializer.serialize("conversation:joined", joined));
        return;
      }

      case wsEventNames.messageSend: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        const text = this.readOptionalString(message.payload, "text") ?? "";
        const attachments = this.readAttachments(message.payload);
        const sent = await this.wsCommandHandler.sendMessage(actor, {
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
        const state = await this.wsCommandHandler.markConversationRead(actor, {
          conversationId,
          messageId
        });
        socket.send(this.serializer.serialize("conversation:read:accepted", state));
        return;
      }

      case wsEventNames.typingStart: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        const typing = await this.wsCommandHandler.startTyping(actor, conversationId);
        await this.broadcaster.broadcastConversationEvent(
          typing.conversationId,
          typing.eventType,
          typing.payload
        );
        return;
      }

      case wsEventNames.typingStop: {
        const actor = this.requireActor(socket);
        const conversationId = this.readRequiredString(message.payload, "conversationId");
        const typing = await this.wsCommandHandler.stopTyping(actor, conversationId);
        await this.broadcaster.broadcastConversationEvent(
          typing.conversationId,
          typing.eventType,
          typing.payload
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

  private requireActor(socket: WebSocket): Actor {
    const actor = this.actors.get(socket);
    if (!actor) {
      throw new Error("Socket is not authenticated");
    }

    return actor;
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
