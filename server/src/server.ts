import http from "node:http";
import { createApp } from "./app";
import { getServerConfig } from "./config";
import { connectToMongo } from "./customers/customerRepository";

function safeMongoErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return "Unknown MongoDB connection error.";
  }

  return error.message.replace(/mongodb(?:\+srv)?:\/\/\S+/gi, "[MongoDB URI redacted]");
}

export async function startServer() {
  const config = getServerConfig();

  if (!config.mongoUri) {
    console.error("MongoDB connection failed: MONGODB_URI is not configured.");
  } else {
    try {
      await connectToMongo(config.mongoUri);
      console.log("MongoDB connected successfully.");
    } catch (error) {
      console.error(`MongoDB connection failed: ${safeMongoErrorMessage(error)}`);
    }
  }

  const server = http.createServer(createApp(config));

  server.listen(config.port, "0.0.0.0", () => {
    console.log(`Server listening on 0.0.0.0:${config.port}`);
  });

  return server;
}
