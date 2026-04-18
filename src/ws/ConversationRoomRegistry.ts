import WebSocket from "ws";

export class ConversationRoomRegistry {
  private readonly rooms = new Map<string, Set<WebSocket>>();

  join(conversationId: string, socket: WebSocket): void {
    const room = this.rooms.get(conversationId) ?? new Set<WebSocket>();
    room.add(socket);
    this.rooms.set(conversationId, room);
  }

  leaveAll(socket: WebSocket): void {
    for (const room of this.rooms.values()) {
      room.delete(socket);
    }
  }

  broadcast(conversationId: string, message: string): void {
    const room = this.rooms.get(conversationId);
    if (!room) {
      return;
    }

    for (const socket of room) {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(message);
      }
    }
  }
}
