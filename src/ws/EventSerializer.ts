export class EventSerializer {
  serialize(type: string, payload: unknown): string {
    return JSON.stringify({
      type,
      payload
    });
  }
}
