import { randomUUID } from "node:crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { AccessToken, LiveKitAPI } from "livekit-server-sdk";
import { z } from "zod";
import type { ServerConfig } from "../config";
import { findDemoCustomer } from "../customers/customerRepository";
import type { CustomerRecord } from "../customers/customer";

const tokenRequestSchema = z.object({}).strict();

export function createLiveKitRouter(
  config: ServerConfig,
  loadCustomer: (uri: string) => Promise<CustomerRecord | null> = findDemoCustomer,
) {
  const router = Router();

  router.use(
    "/token",
    rateLimit({
      windowMs: 60_000,
      limit: 10,
      standardHeaders: "draft-8",
      legacyHeaders: false,
    }),
  );

  router.post("/token", async (request, response) => {
    const parsedRequest = tokenRequestSchema.safeParse(request.body);
    if (!parsedRequest.success) {
      response.status(400).json({ error: "Invalid LiveKit token request." });
      return;
    }

    if (!config.livekit) {
      response.status(503).json({ error: "LiveKit is not configured." });
      return;
    }

    if (!config.mongoUri) {
      response.status(503).json({ error: "MongoDB is not configured." });
      return;
    }

    let customer: CustomerRecord | null;
    try {
      customer = await loadCustomer(config.mongoUri);
    } catch (error) {
      console.error("Failed to load the demo customer for LiveKit.", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
      response.status(503).json({ error: "Could not load the demo account." });
      return;
    }

    if (!customer) {
      response.status(503).json({ error: "The demo customer has not been seeded." });
      return;
    }

    try {
      const { apiKey, apiSecret, url } = config.livekit;
      const roomName = `support-${randomUUID()}`;
      const accessToken = new AccessToken(apiKey, apiSecret, {
        identity: `${customer._id}-${randomUUID()}`,
        name: customer.name,
        ttl: "15m",
      });

      accessToken.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
      });

      const token = await accessToken.toJwt();
      const livekit = new LiveKitAPI({ host: url, apiKey, secret: apiSecret });
      await livekit.agentDispatch.createDispatch(roomName, config.supportAgentName);

      response.json({ token, url, roomName });
    } catch (error) {
      console.error("Failed to create LiveKit session.", error);
      response.status(500).json({ error: "Could not create a LiveKit session." });
    }
  });

  return router;
}
