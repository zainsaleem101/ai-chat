export const SUPPORT_AGENT_NAME = "support-voice-agent";

export interface ServerConfig {
  port: number;
  allowedClientOrigins: string[];
  supportAgentName: string;
  mongoUri: string | null;
  demoSeedEnabled: boolean;
  livekit: {
    url: string;
    apiKey: string;
    apiSecret: string;
  } | null;
}

export function getServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  const origins = new Set(
    (env.CLIENT_ORIGIN ?? "http://localhost:5173")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  if (env.NODE_ENV !== "production") {
    origins.add("http://localhost:5174");
    origins.add("http://127.0.0.1:5173");
    origins.add("http://127.0.0.1:5174");
  }

  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: apiKey, LIVEKIT_API_SECRET: apiSecret } = env;
  const livekit = url && apiKey && apiSecret ? { url, apiKey, apiSecret } : null;
  const mongoUri = env.MONGODB_URI?.trim() || null;

  return {
    port,
    allowedClientOrigins: [...origins],
    supportAgentName: SUPPORT_AGENT_NAME,
    mongoUri,
    demoSeedEnabled:
      env.NODE_ENV !== "production" || env.ENABLE_DEMO_SEED_API === "true",
    livekit,
  };
}

export function getMongoUri(env: NodeJS.ProcessEnv = process.env): string {
  const uri = env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error("MONGODB_URI is required by the LiveKit agent.");
  }
  return uri;
}
