import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import mongoose from "mongoose";
import type { ServerConfig } from "./config";
import type { CustomerRecord } from "./customers/customer";
import {
  findDemoCustomer,
  seedDemoCustomer,
} from "./customers/customerRepository";
import { createDemoCustomerRouter } from "./routes/demoCustomer";
import { createLiveKitRouter } from "./routes/livekit";
import type { SupporterRecord } from "./support/supporter";
import { seedDemoSupporters } from "./support/supportRepository";

interface AppDependencies {
  findDemoCustomer?: (uri: string) => Promise<CustomerRecord | null>;
  seedDemoCustomer?: (uri: string) => Promise<CustomerRecord>;
  seedDemoSupporters?: (uri: string) => Promise<SupporterRecord[]>;
  isMongoConnected?: () => boolean;
  isQdrantConfigured?: () => boolean;
}

export function createApp(
  config: ServerConfig,
  dependencies: AppDependencies = {},
  app = express(),
) {
  app.use(helmet());
  app.use(cors({ origin: config.allowedClientOrigins }));
  app.use(express.json({ limit: "1mb" }));
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 60,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );

  app.get("/", (_request, response) => {
    response.type("text/plain").send("Server is running.");
  });

  app.get("/health", (_request, response) => {
    response.json({
      status: "ok",
      livekitConfigured: config.livekit !== null,
    });
  });

  app.get("/health/ready", (_request, response) => {
    const mongoConnected = dependencies.isMongoConnected?.() ?? mongoose.connection.readyState === 1;
    const qdrantConfigured =
      dependencies.isQdrantConfigured?.() ??
      Boolean(
        process.env.QDRANT_CLUSTER_ENDPOINT?.trim() &&
          process.env.QDRANT_API_KEY?.trim(),
      );
    const checks = {
      mongoConnected,
      livekitConfigured: config.livekit !== null,
      qdrantConfigured,
    };
    const ready = Object.values(checks).every(Boolean);
    response.status(ready ? 200 : 503).json({
      status: ready ? "ready" : "not_ready",
      checks,
    });
  });

  app.use("/api/livekit", createLiveKitRouter(config, dependencies.findDemoCustomer));
  app.use(
    "/api/demo-customer",
    createDemoCustomerRouter(config, {
      findCustomer: dependencies.findDemoCustomer ?? findDemoCustomer,
      seedCustomer: dependencies.seedDemoCustomer ?? seedDemoCustomer,
      seedSupporters: dependencies.seedDemoSupporters ?? seedDemoSupporters,
    }),
  );
  return app;
}
