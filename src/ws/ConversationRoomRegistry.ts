import WebSocket from "ws";

export class ConversationRoomRegistry {
  private readonly rooms = new Map<string, Set<WebSocket>>();
  private readonly socketRooms = new Map<WebSocket, Set<string>>();

  join(conversationId: string, socket: WebSocket): void {
    const room = this.rooms.get(conversationId) ?? new Set<WebSocket>();
    room.add(socket);
    this.rooms.set(conversationId, room);

    const memberships = this.socketRooms.get(socket) ?? new Set<string>();
    memberships.add(conversationId);
    this.socketRooms.set(socket, memberships);
  }

  leaveAll(socket: WebSocket): void {
    const memberships = this.socketRooms.get(socket);
    if (!memberships) {
      return;
    }

    for (const conversationId of memberships) {
      const room = this.rooms.get(conversationId);
      if (!room) {
        continue;
      }

      room.delete(socket);
      if (room.size === 0) {
        this.rooms.delete(conversationId);
      }
    }

    this.socketRooms.delete(socket);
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
