import mongoose from "mongoose";
import { env } from "./env.js";

/** Connect to MongoDB using Mongoose and fail fast on connection errors. */
export async function connectDB(): Promise<void> {
  await mongoose.connect(env.MONGODB_CLIENT, {
    dbName: env.MONGODB_NAME,
  });
}

/** Return true when Mongoose has an active ready connection. */
export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}
