import mongoose, { type ClientSession, type Connection, type Schema } from "mongoose";

export type MongoosePersistence<TSchema extends Schema> = mongoose.InferSchemaType<TSchema> & {
  _id: mongoose.Types.ObjectId;
};

export class BaseMongoRepository {
  constructor(protected readonly connection: Connection = mongoose.connection) {}

  protected paginateCursor<T extends { id: string }>(
    items: T[],
    limit: number
  ): { items: T[]; nextCursor: string | null } {
    if (items.length <= limit) {
      return {
        items,
        nextCursor: null
      };
    }

    const visibleItems = items.slice(0, limit);

    return {
      items: visibleItems,
      nextCursor: items[limit]?.id ?? null
    };
  }

  async withTransaction<TResult>(
    callback: (session: ClientSession) => Promise<TResult>
  ): Promise<TResult> {
    const session = await this.connection.startSession();

    try {
      let result!: TResult;
      await session.withTransaction(async () => {
        result = await callback(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }
}
