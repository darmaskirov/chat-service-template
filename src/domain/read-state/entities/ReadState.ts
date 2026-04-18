export class ReadState {
  constructor(
    public readonly conversationId: string,
    public readonly userId: string,
    public readonly lastReadMessageId: string | null,
    public readonly updatedAt: string
  ) {}
}
