import "dotenv/config";
import { readFile } from "node:fs/promises";
import {
  POLICY_COLLECTION,
  POLICY_EMBEDDING_MODEL,
  POLICY_VECTOR_SIZE,
  getQdrantClient,
} from "../policies/qdrant";
import { chunkPolicyMarkdown } from "../policies/chunkPolicies";

const POLICY_SOURCE = "temu-demo-policies.md";
const POLICY_VERSION = "demo-2026-01";
const POLICY_PATH = new URL("../../data/policies/temu-demo-policies.md", import.meta.url);

async function ensureKeywordIndex(fieldName: string): Promise<void> {
  const qdrant = getQdrantClient();
  const collection = await qdrant.getCollection(POLICY_COLLECTION);
  const existingIndex = collection.payload_schema[fieldName];

  if (existingIndex) {
    if (existingIndex.data_type !== "keyword") {
      throw new Error(`Qdrant payload field "${fieldName}" must have a keyword index.`);
    }
    return;
  }

  await qdrant.createPayloadIndex(POLICY_COLLECTION, {
    field_name: fieldName,
    field_schema: "keyword",
    wait: true,
  });
}

async function main(): Promise<void> {
  const sourceText = await readFile(POLICY_PATH, "utf8");
  const chunks = chunkPolicyMarkdown(sourceText, POLICY_SOURCE);
  if (chunks.length === 0) {
    throw new Error(`No policy chunks were created from ${POLICY_SOURCE}.`);
  }
  const qdrant = getQdrantClient();

  const collection = await qdrant.collectionExists(POLICY_COLLECTION);
  if (!collection.exists) {
    await qdrant.createCollection(POLICY_COLLECTION, {
      vectors: { size: POLICY_VECTOR_SIZE, distance: "Cosine" },
    });
  }

  await ensureKeywordIndex("source");
  await ensureKeywordIndex("chunkKey");
  await ensureKeywordIndex("tier");
  await ensureKeywordIndex("rank");

  await qdrant.upsert(POLICY_COLLECTION, {
    wait: true,
    points: chunks.map((chunk) => ({
      id: chunk.id,
      vector: {
        text: chunk.text,
        model: POLICY_EMBEDDING_MODEL,
      },
      payload: {
        chunkKey: chunk.chunkKey,
        title: chunk.title,
        section: chunk.section,
        text: chunk.text,
        source: POLICY_SOURCE,
        version: POLICY_VERSION,
        effectiveDate: "2026-01-01",
        region: "US",
        product: "all",
        rank: chunk.rank,
        tier: chunk.tier,
        audience: `${chunk.tier}:${chunk.rank}`,
        fictionalDemoData: true,
      },
    })),
  });

  await qdrant.delete(POLICY_COLLECTION, {
    wait: true,
    filter: {
      must: [{ key: "source", match: { value: POLICY_SOURCE } }],
      must_not: [{
        key: "chunkKey",
        match: { any: chunks.map((chunk) => chunk.chunkKey) },
      }],
    },
  });

  console.log(`Indexed ${chunks.length} policy chunks in "${POLICY_COLLECTION}".`);
}

main().catch((error: unknown) => {
  console.error("Policy ingestion failed:", error);
  process.exitCode = 1;
});
