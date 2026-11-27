import assert from "node:assert/strict";
import test from "node:test";
import { DEMO_CUSTOMER_DEFAULTS } from "../customers/customer";
import {
  evaluateMockRefundEligibility,
  getDemoProfileSummary,
  MAX_MOCK_REFUND_CENTS,
  SupportWorkflowGuard,
  verifyDemoIdentity,
} from "./supportWorkflow";

test("demo profile summary shares tier and rank without exposing identifiers or account status", () => {
  assert.deepEqual(getDemoProfileSummary(DEMO_CUSTOMER_DEFAULTS), {
    tier: "pro",
    rank: "silver",
    planName: "Demo Pro",
  });
});

test("demo identity verification accepts only the seeded ID or email", () => {
  assert.deepEqual(verifyDemoIdentity(DEMO_CUSTOMER_DEFAULTS, " Alex.Morgan@example.test "), {
    verified: true,
  });
  assert.deepEqual(verifyDemoIdentity(DEMO_CUSTOMER_DEFAULTS, "demo-customer-001"), {
    verified: true,
  });
  assert.deepEqual(verifyDemoIdentity(DEMO_CUSTOMER_DEFAULTS, "alex@example.test"), {
    verified: false,
  });
});

test("mock refund eligibility enforces amount, active account/contract, and tier", () => {
  assert.equal(evaluateMockRefundEligibility(DEMO_CUSTOMER_DEFAULTS, 1).eligible, true);
  assert.equal(
    evaluateMockRefundEligibility(DEMO_CUSTOMER_DEFAULTS, 2_500).eligible,
    true,
  );
  assert.equal(evaluateMockRefundEligibility(DEMO_CUSTOMER_DEFAULTS, 2_501).eligible, false);
  assert.equal(
    evaluateMockRefundEligibility(DEMO_CUSTOMER_DEFAULTS, MAX_MOCK_REFUND_CENTS + 1).eligible,
    false,
  );
  assert.equal(evaluateMockRefundEligibility(DEMO_CUSTOMER_DEFAULTS, 0).eligible, false);
  assert.equal(
    evaluateMockRefundEligibility(
      { ...DEMO_CUSTOMER_DEFAULTS, tier: "free" },
      100,
    ).eligible,
    false,
  );
  assert.equal(
    evaluateMockRefundEligibility(
      { ...DEMO_CUSTOMER_DEFAULTS, contractStatus: "expired" },
      100,
    ).eligible,
    false,
  );
  assert.equal(
    evaluateMockRefundEligibility(
      { ...DEMO_CUSTOMER_DEFAULTS, accountStatus: "suspended" },
      100,
    ).eligible,
    false,
  );
});

test("refund workflow blocks actions until identity, entitlement, and policy checks pass", () => {
  const workflow = new SupportWorkflowGuard();
  assert.equal(workflow.isIdentityVerified(), false);
  assert.equal(workflow.authorizeMockRefund(DEMO_CUSTOMER_DEFAULTS, 1).blockedBy, "identity");
  assert.equal(workflow.checkEntitlement(DEMO_CUSTOMER_DEFAULTS).checked, false);

  assert.equal(
    workflow.verifyIdentity(DEMO_CUSTOMER_DEFAULTS, "wrong@example.test").verified,
    false,
  );
  assert.equal(workflow.isIdentityVerified(), false);
  assert.equal(workflow.checkEntitlement(DEMO_CUSTOMER_DEFAULTS).checked, false);
  assert.equal(workflow.authorizeMockRefund(DEMO_CUSTOMER_DEFAULTS, 1).blockedBy, "identity");

  assert.equal(
    workflow.verifyIdentity(DEMO_CUSTOMER_DEFAULTS, DEMO_CUSTOMER_DEFAULTS.email).verified,
    true,
  );
  assert.equal(workflow.isIdentityVerified(), true);
  assert.deepEqual(workflow.checkEntitlement(DEMO_CUSTOMER_DEFAULTS), {
    checked: true,
    eligible: true,
    reason: "The demo account meets the mock refund limits.",
  });
  assert.equal(workflow.authorizeMockRefund(DEMO_CUSTOMER_DEFAULTS, 1).blockedBy, "policy");

  workflow.recordPolicyEvidence(true, false);
  assert.equal(workflow.authorizeMockRefund(DEMO_CUSTOMER_DEFAULTS, 1).blockedBy, "policy");
  workflow.recordPolicyEvidence(true, true, false, true, true);
  assert.deepEqual(workflow.authorizeMockRefund(DEMO_CUSTOMER_DEFAULTS, 2_500), {
    eligible: true,
    reason: "The demo account meets the mock refund limits.",
    blockedBy: null,
  });
  assert.equal(workflow.authorizeMockRefund(DEMO_CUSTOMER_DEFAULTS, 2_501).eligible, false);
});

test("refund limits use the lower of the subscription tier and customer rank", () => {
  assert.equal(
    evaluateMockRefundEligibility(
      { ...DEMO_CUSTOMER_DEFAULTS, tier: "enterprise", rank: "standard" },
      1_000,
    ).eligible,
    true,
  );
  assert.equal(
    evaluateMockRefundEligibility(
      { ...DEMO_CUSTOMER_DEFAULTS, tier: "enterprise", rank: "standard" },
      1_001,
    ).eligible,
    false,
  );
  assert.equal(
    evaluateMockRefundEligibility(
      { ...DEMO_CUSTOMER_DEFAULTS, tier: "free", rank: "gold" },
      1,
    ).eligible,
    false,
  );
});

test("account updates require identity, active contract, and account/tier/rank policy evidence", () => {
  const workflow = new SupportWorkflowGuard();
  const update = { field: "rank", value: "gold" } as const;
  assert.equal(
    workflow.authorizeAccountUpdate(DEMO_CUSTOMER_DEFAULTS, update).blockedBy,
    "identity",
  );

  workflow.verifyIdentity(DEMO_CUSTOMER_DEFAULTS, DEMO_CUSTOMER_DEFAULTS.email);
  assert.equal(
    workflow.authorizeAccountUpdate(DEMO_CUSTOMER_DEFAULTS, update).blockedBy,
    "policy",
  );
  workflow.recordPolicyEvidence(true, false, true, true, false);
  assert.equal(
    workflow.authorizeAccountUpdate(DEMO_CUSTOMER_DEFAULTS, update).blockedBy,
    "policy",
  );
  workflow.recordPolicyEvidence(true, false, true, true, true);
  assert.equal(
    workflow.authorizeAccountUpdate(DEMO_CUSTOMER_DEFAULTS, update).eligible,
    true,
  );
  assert.equal(
    workflow.authorizeAccountUpdate(
      { ...DEMO_CUSTOMER_DEFAULTS, contractStatus: "expired" },
      update,
    ).blockedBy,
    "entitlement",
  );
});
