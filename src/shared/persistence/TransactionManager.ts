import { TransactionContext } from "./TransactionContext.js";

export interface TransactionManager {
  runInTransaction<TResult>(
    callback: (context: TransactionContext) => Promise<TResult>
  ): Promise<TResult>;
}
