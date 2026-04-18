export interface DistributedRoomEvent<TPayload = unknown> {
  originInstanceId: string;
  conversationId: string;
  type: string;
  payload: TPayload;
}
