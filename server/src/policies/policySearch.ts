import {
  POLICY_COLLECTION,
  POLICY_EMBEDDING_MODEL,
  POLICY_SCORE_THRESHOLD,
  getQdrantClient,
} from "./qdrant";

interface PolicyResultPayload {
  title?: unknown;
  section?: unknown;
  text?: unknown;
  source?: unknown;
  region?: unknown;
  tier?: unknown;
  rank?: unknown;
}

export interface PolicyQueryOptions {
  collectionName: string;
  embeddingModel: string;
  limit: number;
  scoreThreshold: number;
  tier: "free" | "pro" | "enterprise" | "all";
  rank: "standard" | "silver" | "gold" | "all";
}

export interface PolicyQueryPoint {
  score: number;
  payload: unknown;
}

export type PolicyQueryRunner = (
  query: string,
  options: PolicyQueryOptions,
) => Promise<PolicyQueryPoint[]>;

export interface PolicyQueryRetryOptions {
  maxAttempts?: number;
  wait?: (delayMs: number) => Promise<void>;
}

export interface PolicySearchResult {
  hasEvidence: boolean;
  message?: string;
  results: Array<{
    score: number;
    title: string;
    section: string;
    source: string;
    region: string;
    text: string;
    tier: PolicyQueryOptions["tier"];
    rank: PolicyQueryOptions["rank"];
  }>;
}

export function buildPolicyFilter(
  options: Pick<PolicyQueryOptions, "tier" | "rank">,
) {
  return {
    must: [
      {
        should: [
          { key: "tier", match: { value: options.tier } },
          { key: "tier", match: { value: "all" } },
        ],
      },
      {
        should: [
          { key: "rank", match: { value: options.rank } },
          { key: "rank", match: { value: "all" } },
        ],
      },
    ],
  };
}

const queryQdrant: PolicyQueryRunner = async (query, options) => {
  const qdrant = getQdrantClient();
  const response = await qdrant.query(options.collectionName, {
    query: {
      text: query,
      model: options.embeddingModel,
    },
    filter: buildPolicyFilter(options),
    limit: options.limit,
    score_threshold: options.scoreThreshold,
    with_payload: true,
  });
  return response.points.map((point) => ({
    score: point.score,
    payload: point.payload,
  }));
};

function isRetryablePolicyError(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const status =
    "status" in error && typeof error.status === "number"
      ? error.status
      : "statusCode" in error && typeof error.statusCode === "number"
        ? error.statusCode
        : undefined;
  if (status === 429 || (status !== undefined && status >= 500)) return true;

  const code =
    "code" in error && typeof error.code === "string"
      ? error.code
      : "cause" in error &&
          error.cause !== null &&
          typeof error.cause === "object" &&
          "code" in error.cause &&
          typeof error.cause.code === "string"
        ? error.cause.code
        : undefined;
  return [
    "ECONNRESET",
    "ETIMEDOUT",
    "ECONNREFUSED",
    "EAI_AGAIN",
    "UND_ERR_CONNECT_TIMEOUT",
    "UND_ERR_SOCKET",
  ].includes(code ?? "");
}

async function retryPolicyQuery(
  queryRunner: PolicyQueryRunner,
  query: string,
  options: PolicyQueryOptions,
  {
    maxAttempts = 3,
    wait = (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)),
  }: PolicyQueryRetryOptions = {},
): Promise<PolicyQueryPoint[]> {
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new Error("Policy query maxAttempts must be a positive integer.");
  }

  for (let attempt = 1; ; attempt += 1) {
    try {
      return await queryRunner(query, options);
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryablePolicyError(error)) throw error;
      await wait(100 * 2 ** (attempt - 1));
    }
  }
}

export async function searchPolicies(
  query: string,
  queryRunner: PolicyQueryRunner = queryQdrant,
  tier: PolicyQueryOptions["tier"] = "all",
  retryOptions?: PolicyQueryRetryOptions,
  rank: PolicyQueryOptions["rank"] = "all",
): Promise<PolicySearchResult> {
  const points = await retryPolicyQuery(
    queryRunner,
    query,
    {
      collectionName: POLICY_COLLECTION,
      embeddingModel: POLICY_EMBEDDING_MODEL,
      limit: 8,
      scoreThreshold: POLICY_SCORE_THRESHOLD,
      tier,
      rank,
    },
    retryOptions,
  );

  const results = points.flatMap((point) => {
    const payload = (point.payload ?? {}) as PolicyResultPayload;
    if (
      !Number.isFinite(point.score) ||
      point.score < POLICY_SCORE_THRESHOLD ||
      typeof payload.text !== "string" ||
      payload.text.trim().length === 0
    ) {
      return [];
    }

    const resultTier: PolicyQueryOptions["tier"] =
      payload.tier === "free" || payload.tier === "pro" || payload.tier === "enterprise"
        ? payload.tier
        : "all";
    const resultRank: PolicyQueryOptions["rank"] =
      payload.rank === "standard" || payload.rank === "silver" || payload.rank === "gold"
        ? payload.rank
        : "all";
    return [
      {
        score: point.score,
        title: typeof payload.title === "string" ? payload.title : "Demo policy",
        section:
          typeof payload.section === "string" ? payload.section : "Unspecified section",
        source: typeof payload.source === "string" ? payload.source : "Unknown source",
        region: typeof payload.region === "string" ? payload.region : "Unspecified",
        text: payload.text,
        tier: resultTier,
        rank: resultRank,
      },
    ];
  });

  if (results.length === 0) {
    return {
      hasEvidence: false,
      message:
        "No policy evidence met the retrieval threshold. Do not guess; clarify or escalate.",
      results: [],
    };
  }

  return { hasEvidence: true, results };
}
