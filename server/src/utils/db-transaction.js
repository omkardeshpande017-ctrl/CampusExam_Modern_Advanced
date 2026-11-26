import mongoose from "mongoose";

/**
 * Runs `fn(session)` inside a MongoDB transaction when supported by the deployment
 * (replica set / mongos), and gracefully falls back to `fn(null)` on standalone
 * local MongoDB instances that do not support multi-document transactions.
 */
export async function runWithOptionalTransaction(fn) {
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || "");
    if (
      err?.code === 20 ||
      msg.includes("Transaction numbers are only allowed on a replica set") ||
      msg.includes("Sessions are not supported") ||
      msg.includes("does not support transactions")
    ) {
      return await fn(null);
    }
    throw err;
  } finally {
    if (session) {
      try {
        await session.endSession();
      } catch {}
    }
  }
}
