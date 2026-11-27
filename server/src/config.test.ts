import assert from "node:assert/strict";
import test from "node:test";
import { getServerConfig } from "./config";

test("server config parses port and deduplicates allowed origins", () => {
  const config = getServerConfig({
    NODE_ENV: "production",
    PORT: "4100",
    CLIENT_ORIGIN: "https://app.example, https://admin.example,https://app.example",
    LIVEKIT_URL: "wss://livekit.example",
    LIVEKIT_API_KEY: "test-key",
    LIVEKIT_API_SECRET: "test-secret",
    MONGODB_URI: "mongodb://localhost:27017/demo",
  });

  assert.equal(config.port, 4100);
  assert.deepEqual(config.allowedClientOrigins, [
    "https://app.example",
    "https://admin.example",
  ]);
  assert.equal(config.livekit?.url, "wss://livekit.example");
  assert.equal(config.mongoUri, "mongodb://localhost:27017/demo");
  assert.equal(config.demoSeedEnabled, false);
});

test("demo customer seeding is enabled outside production", () => {
  const config = getServerConfig({ NODE_ENV: "development" });

  assert.equal(config.demoSeedEnabled, true);
});

test("server config rejects invalid ports", () => {
  assert.throws(
    () => getServerConfig({ PORT: "70000" }),
    /PORT must be an integer between 1 and 65535/,
  );
});
