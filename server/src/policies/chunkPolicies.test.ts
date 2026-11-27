import assert from "node:assert/strict";
import test from "node:test";
import { chunkPolicyMarkdown } from "./chunkPolicies";

test("policy chunks parse tier and rank audience tags while keeping headings readable", () => {
  const chunks = chunkPolicyMarkdown(
    [
      "# Demo policy",
      "",
      "## Shared guidance",
      "",
      "Applies to everyone.",
      "",
      "## Pro plan [tier=pro; rank=all]",
      "",
      "Applies to Pro subscribers.",
      "",
      "## Gold rank [tier=all; rank=gold]",
      "",
      "Applies to Gold members.",
    ].join("\n"),
    "demo.md",
  );

  assert.deepEqual(
    chunks.map(({ section, tier, rank }) => ({ section, tier, rank })),
    [
      { section: "Shared guidance", tier: "all", rank: "all" },
      { section: "Pro plan", tier: "pro", rank: "all" },
      { section: "Gold rank", tier: "all", rank: "gold" },
    ],
  );
});
