import "dotenv/config";
import mongoose from "mongoose";
import app from "./app.js";

const port = Number(process.env.PORT || 5001);
if (
  process.env.NODE_ENV === "production" &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
) {
  console.error("JWT_SECRET must be configured with at least 32 characters in production.");
  process.exit(1);
}

const mongoOptions = {
  maxPoolSize: Number(process.env.MONGO_MAX_POOL_SIZE || 100),
  minPoolSize: Number(process.env.MONGO_MIN_POOL_SIZE || 5),
  serverSelectionTimeoutMS: Number(process.env.MONGO_SERVER_SELECTION_MS || 5000),
  socketTimeoutMS: Number(process.env.MONGO_SOCKET_TIMEOUT_MS || 45000),
};

let httpServer;

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down gracefully...`);
  if (httpServer) {
    await new Promise((resolve) => httpServer.close(resolve));
  }
  await mongoose.disconnect();
  process.exit(0);
}

try {
  await mongoose.connect(process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/campusexam", mongoOptions);
  console.log("MongoDB connected");
  const backlog = Number(process.env.HTTP_BACKLOG || 1024);
  httpServer = app.listen(port, "0.0.0.0", backlog, () =>
    console.log(`CampusExam API listening on http://localhost:${port}`)
  );
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
} catch (err) {
  console.error("Unable to connect to MongoDB:", err.message);
  process.exit(1);
}
