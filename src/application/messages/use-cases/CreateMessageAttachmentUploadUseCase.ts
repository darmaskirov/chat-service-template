import { MediaAdapter } from "#infra/integrations/media/MediaAdapter.js";
import { Actor } from "#shared/types/Actor.js";

export class CreateMessageAttachmentUploadUseCase {
  constructor(private readonly mediaAdapter: MediaAdapter) {}

  async execute(
    actor: Actor,
    input: { type: string; fileName: string; mimeType: string; size: number }
  ) {
    return this.mediaAdapter.createUploadTicket(actor.userId, input);
  }
}
