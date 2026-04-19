import mongoose from "mongoose";

export function createId(_prefix: string): string {
  return new mongoose.Types.ObjectId().toHexString();
}
