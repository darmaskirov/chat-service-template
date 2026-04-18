export class MessageReaction {
  constructor(
    public readonly id: string,
    public readonly messageId: string,
    public readonly actorId: string,
    public readonly emoji: string,
    public readonly createdAt: string
  ) {}
}
