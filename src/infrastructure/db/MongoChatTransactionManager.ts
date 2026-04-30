import { BaseMongoRepository } from "#infra/db/MongoRepositoryBase.js";
import mongoose, { type ClientSession } from "mongoose";

import { TransactionContext } from "#shared/persistence/TransactionContext.js";
import { TransactionManager } from "#shared/persistence/TransactionManager.js";

class MongoTransactionRunner extends BaseMongoRepository {}

export class MongoChatTransactionManager implements TransactionManager {
  private readonly runner: MongoTransactionRunner;

  constructor(connection: mongoose.Connection = mongoose.connection) {
    this.runner = new MongoTransactionRunner(connection);
  }

  async runInTransaction<TResult>(
    callback: (context: TransactionContext) => Promise<TResult>
  ): Promise<TResult> {
    return this.runner.withTransaction(async (session: ClientSession) =>
      callback({ session })
    );
  }
}
