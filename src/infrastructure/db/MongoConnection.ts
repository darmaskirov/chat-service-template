import mongoose from "mongoose";

import { Logger } from "../logger/Logger.js";

export class MongoConnection {
  private readonly logger = new Logger("MongoConnection");
  private connected = false;

  constructor(private readonly mongoUri: string) {}

  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }

    await mongoose.connect(this.mongoUri);
    this.connected = true;
    this.logger.info("MongoDB connected", { mongoUri: this.mongoUri });
  }

  async disconnect(): Promise<void> {
    if (!this.connected) {
      return;
    }

    await mongoose.disconnect();
    this.connected = false;
    this.logger.info("MongoDB disconnected");
  }

  get connection() {
    return mongoose.connection;
  }
}
