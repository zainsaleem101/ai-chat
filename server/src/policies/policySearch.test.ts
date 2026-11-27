import assert from "node:assert/strict";
import test from "node:test";
import {
  parsePolicyScoreThreshold,
  POLICY_COLLECTION,
  POLICY_EMBEDDING_MODEL,
  POLICY_SCORE_THRESHOLD,
} from "./qdrant";
import {
  buildPolicyFilter,
  searchPolicies,
  type PolicyQueryOptions,
} from "./policySearch";

test("policy filter requires both matching tier and rank, while allowing shared chunks", () => {
  assert.deepEqual(buildPolicyFilter({ tier: "pro", rank: "silver" }), {
    must: [
      {
        should: [
          { key: "tier", match: { value: "pro" } },
          { key: "tier", match: { value: "all" } },
        ],
      },
      {
        should: [
          { key: "rank", match: { value: "silver" } },
          { key: "rank", match: { value: "all" } },
        ],
      },
    ],
  });
});

test("policy search sends the configured threshold and maps only grounded payloads", async () => {
  let receivedQuery = "";
  let receivedOptions: PolicyQueryOptions | null = null;
  const result = await searchPolicies("refund delivery", async (query, options) => {
    receivedQuery = query;
    receivedOptions = options;
    return [
      {
        score: 0.82,
        payload: {
          title: "Returns and refunds",
          section: "Refund review",
          source: "demo-policy.md",
          region: "United States",
          text: "A refund follows review of the returned item.",
          tier: "pro",
          rank: "silver",
        },
      },
      { score: 0.5, payload: { title: "Missing policy text" } },
    ];
  }, "pro", undefined, "silver");

  assert.equal(receivedQuery, "refund delivery");
  assert.deepEqual(receivedOptions, {
    collectionName: POLICY_COLLECTION,
    embeddingModel: POLICY_EMBEDDING_MODEL,
    limit: 8,
    scoreThreshold: POLICY_SCORE_THRESHOLD,
    tier: "pro",
    rank: "silver",
  });
  assert.equal(result.hasEvidence, true);
  assert.deepEqual(result.results, [
    {
      score: 0.82,
      title: "Returns and refunds",
      section: "Refund review",
      source: "demo-policy.md",
      region: "United States",
      text: "A refund follows review of the returned item.",
      tier: "pro",
      rank: "silver",
    },
  ]);
});

test("policy search returns no evidence when all retrieved payloads are unusable", async () => {
  const result = await searchPolicies("unknown policy", async () => [
    { score: 0.2, payload: null },
    { score: 0.8, payload: { title: "No text field" } },
  ]);

  assert.equal(result.hasEvidence, false);
  assert.deepEqual(result.results, []);
});

test("policy search rejects scores below threshold even if the vector store returns them", async () => {
  const result = await searchPolicies("refund", async () => [
    {
      score: POLICY_SCORE_THRESHOLD - 0.01,
      payload: {
        title: "Possible refund policy",
        section: "Refunds",
        source: "policy.md",
        text: "A refund may be available.",
      },
    },
    {
      score: POLICY_SCORE_THRESHOLD,
      payload: {
        title: "Threshold policy",
        section: "Refunds",
        source: "policy.md",
        text: "A refund may be available.",
      },
    },
  ]);
  assert.equal(result.hasEvidence, true);
  assert.equal(result.results.length, 1);
  assert.equal(result.results[0].score, POLICY_SCORE_THRESHOLD);
});

test("policy score threshold defaults safely and rejects invalid configured values", () => {
  assert.equal(parsePolicyScoreThreshold(undefined), 0.35);
  assert.equal(parsePolicyScoreThreshold("0.72"), 0.72);
  assert.throws(() => parsePolicyScoreThreshold("-0.1"), /between 0 and 1/);
  assert.throws(() => parsePolicyScoreThreshold("not-a-score"), /between 0 and 1/);
});

test("policy search retries transient read failures and returns the successful result", async () => {
  let attempts = 0;
  const delays: number[] = [];
  const result = await searchPolicies(
    "refund policy",
    async () => {
      attempts += 1;
      if (attempts < 3) throw { status: 503 };
      return [
        {
          score: 0.8,
          payload: { text: "Demo refund evidence." },
        },
      ];
    },
    "all",
    { wait: async (delayMs) => void delays.push(delayMs) },
  );

  assert.equal(attempts, 3);
  assert.deepEqual(delays, [100, 200]);
  assert.equal(result.hasEvidence, true);
});

test("policy search does not retry non-transient errors", async () => {
  let attempts = 0;
  const failure = { status: 401 };
  await assert.rejects(
    searchPolicies(
      "refund policy",
      async () => {
        attempts += 1;
        throw failure;
      },
      "all",
      { wait: async () => undefined },
    ),
    (error) => error === failure,
  );
  assert.equal(attempts, 1);
});
