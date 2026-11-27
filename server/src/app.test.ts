import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { createApp } from "./app";

test("root endpoint confirms the server is running", async (t) => {
  const server = createServer(
    createApp({
      port: 4000,
      allowedClientOrigins: [],
      supportAgentName: "support-voice-agent",
      mongoUri: null,
      demoSeedEnabled: true,
      livekit: null,
    }),
  );

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert(address && typeof address !== "string");
  const response = await fetch(`http://127.0.0.1:${address.port}/`);

  assert.equal(response.status, 200);
  assert.equal(await response.text(), "Server is running.");
});

test("LiveKit token endpoint validates input and reports missing configuration", async (t) => {
  const server = createServer(
    createApp({
      port: 4000,
      allowedClientOrigins: [],
      supportAgentName: "support-voice-agent",
      mongoUri: null,
      demoSeedEnabled: true,
      livekit: null,
    }),
  );

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert(address && typeof address !== "string");
  const endpoint = `http://127.0.0.1:${address.port}/api/livekit/token`;

  const invalidRequest = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ participantName: 42 }),
  });
  assert.equal(invalidRequest.status, 400);
  assert.deepEqual(await invalidRequest.json(), {
    error: "Invalid LiveKit token request.",
  });

  const unavailable = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(unavailable.status, 503);
  assert.deepEqual(await unavailable.json(), {
    error: "LiveKit is not configured.",
  });

  const seedUnavailable = await fetch(
    `http://127.0.0.1:${address.port}/api/demo-customer/seed`,
    { method: "POST" },
  );
  assert.equal(seedUnavailable.status, 503);
  assert.deepEqual(await seedUnavailable.json(), {
    error: "MongoDB is not configured.",
  });
});

test("demo customer seeding is disabled in production unless explicitly enabled", async (t) => {
  const server = createServer(
    createApp({
      port: 4000,
      allowedClientOrigins: [],
      supportAgentName: "support-voice-agent",
      mongoUri: "mongodb://127.0.0.1:27017/demo",
      demoSeedEnabled: false,
      livekit: null,
    }),
  );

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert(address && typeof address !== "string");
  const response = await fetch(
    `http://127.0.0.1:${address.port}/api/demo-customer/seed`,
    { method: "POST" },
  );

  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: "Demo customer seeding is disabled.",
  });
});

test("demo customer seed endpoint returns the seeded profile", async (t) => {
  const server = createServer(
    createApp(
      {
        port: 4000,
        allowedClientOrigins: [],
        supportAgentName: "support-voice-agent",
        mongoUri: "mongodb://127.0.0.1:27017/demo",
        demoSeedEnabled: true,
        livekit: null,
      },
      {
        findDemoCustomer: async () => ({
          _id: "demo-customer-001",
          name: "Alex Morgan",
          email: "alex.morgan@example.test",
          tier: "pro",
          rank: "silver",
          planName: "Demo Pro",
          contractStatus: "active",
          accountStatus: "active",
          region: "United States",
          preferredLanguage: "English",
        }),
        seedDemoCustomer: async () => ({
          _id: "demo-customer-001",
          name: "Alex Morgan",
          email: "alex.morgan@example.test",
          tier: "pro",
          rank: "silver",
          planName: "Demo Pro",
          contractStatus: "active",
          accountStatus: "active",
          region: "United States",
          preferredLanguage: "English",
        }),
        seedDemoSupporters: async () => [
          {
            _id: "demo-supporter-001",
            name: "Jamie Patel",
            email: "jamie.patel@support.example.test",
            team: "Customer Care",
            timeZone: "America/New_York",
            skills: ["orders", "shipping", "returns", "billing", "general"],
            active: true,
          },
          {
            _id: "demo-supporter-002",
            name: "Taylor Reed",
            email: "taylor.reed@support.example.test",
            team: "Customer Care",
            timeZone: "America/Los_Angeles",
            skills: ["orders", "account", "billing", "policy", "general"],
            active: true,
          },
        ],
      },
    ),
  );

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert(address && typeof address !== "string");
  const response = await fetch(
    `http://127.0.0.1:${address.port}/api/demo-customer/seed`,
    { method: "POST" },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    customer: {
      id: "demo-customer-001",
      name: "Alex Morgan",
      email: "alex.morgan@example.test",
      tier: "pro",
      rank: "silver",
      planName: "Demo Pro",
      contractStatus: "active",
      accountStatus: "active",
      region: "United States",
      preferredLanguage: "English",
    },
    supporters: [
      {
        id: "demo-supporter-001",
        name: "Jamie Patel",
        email: "jamie.patel@support.example.test",
        team: "Customer Care",
        timeZone: "America/New_York",
        skills: ["orders", "shipping", "returns", "billing", "general"],
      },
      {
        id: "demo-supporter-002",
        name: "Taylor Reed",
        email: "taylor.reed@support.example.test",
        team: "Customer Care",
        timeZone: "America/Los_Angeles",
        skills: ["orders", "account", "billing", "policy", "general"],
      },
    ],
  });
});

test("demo customer me endpoint returns the current fixed demo identity", async (t) => {
  const server = createServer(
    createApp(
      {
        port: 4000,
        allowedClientOrigins: [],
        supportAgentName: "support-voice-agent",
        mongoUri: "mongodb://127.0.0.1:27017/demo",
        demoSeedEnabled: true,
        livekit: null,
      },
      {
        findDemoCustomer: async () => ({
          _id: "demo-customer-001",
          name: "Alex Morgan",
          email: "alex.morgan@example.test",
          tier: "pro",
          rank: "silver",
          planName: "Demo Pro",
          contractStatus: "active",
          accountStatus: "active",
          region: "United States",
          preferredLanguage: "English",
        }),
      },
    ),
  );

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert(address && typeof address !== "string");
  const response = await fetch(`http://127.0.0.1:${address.port}/api/demo-customer/me`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    customer: {
      id: "demo-customer-001",
      name: "Alex Morgan",
      tier: "pro",
      rank: "silver",
      planName: "Demo Pro",
      contractStatus: "active",
      accountStatus: "active",
    },
  });
});

test("readiness endpoint reports dependency checks", async (t) => {
  const server = createServer(
    createApp(
      {
        port: 4000,
        allowedClientOrigins: [],
        supportAgentName: "support-voice-agent",
        mongoUri: "mongodb://127.0.0.1:27017/demo",
        demoSeedEnabled: true,
        livekit: { url: "wss://livekit.example.test", apiKey: "test-key", apiSecret: "test-secret" },
      },
      {
        isMongoConnected: () => true,
        isQdrantConfigured: () => true,
      },
    ),
  );
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(
    () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  );

  const address = server.address();
  assert(address && typeof address !== "string");
  const response = await fetch(`http://127.0.0.1:${address.port}/health/ready`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ready",
    checks: {
      mongoConnected: true,
      livekitConfigured: true,
      qdrantConfigured: true,
    },
  });
});
