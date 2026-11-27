import { QdrantClient } from "@qdrant/js-client-rest";

export const POLICY_COLLECTION = "support_policy_chunks";
export const POLICY_EMBEDDING_MODEL = "sentence-transformers/all-minilm-l6-v2";
export const POLICY_VECTOR_SIZE = 384;

export function parsePolicyScoreThreshold(value: string | undefined): number {
  if (value === undefined || value.trim() === "") return 0.35;
  const threshold = Number(value);
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error("POLICY_SCORE_THRESHOLD must be a number between 0 and 1.");
  }
  return threshold;
}

export const POLICY_SCORE_THRESHOLD = parsePolicyScoreThreshold(
  process.env.POLICY_SCORE_THRESHOLD,
);

let client: QdrantClient | undefined;

export function getQdrantClient(): QdrantClient {
  if (client) return client;

  const url = process.env.QDRANT_CLUSTER_ENDPOINT?.trim();
  const apiKey = process.env.QDRANT_API_KEY?.trim();
  if (!url || !apiKey) {
    throw new Error(
      "QDRANT_CLUSTER_ENDPOINT and QDRANT_API_KEY must be configured in the server environment.",
    );
  }

  client = new QdrantClient({ url, apiKey });
  return client;
}
