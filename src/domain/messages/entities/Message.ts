import { MediaAttachment } from "#infra/integrations/media/MediaAdapter.js";

export class Message {
  constructor(
    public readonly id: string,
    public readonly conversationId: string,
    public readonly senderId: string,
    public readonly text: string,
    public readonly attachments: MediaAttachment[],
    public readonly createdAt: string,
    public readonly updatedAt?: string,
    public readonly deletedAt?: string
  ) {}
}
