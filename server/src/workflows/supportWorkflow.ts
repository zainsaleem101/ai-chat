import type { CustomerRecord } from "../customers/customer";

export const MAX_MOCK_REFUND_CENTS = 5_000;

const TIER_REFUND_LIMITS_CENTS: Record<CustomerRecord["tier"], number> = {
  free: 0,
  pro: 2_500,
  enterprise: MAX_MOCK_REFUND_CENTS,
};

const RANK_REFUND_LIMITS_CENTS: Record<CustomerRecord["rank"], number> = {
  standard: 1_000,
  silver: 2_500,
  gold: MAX_MOCK_REFUND_CENTS,
};

export type DemoAccountUpdate =
  | { field: "tier"; value: CustomerRecord["tier"] }
  | { field: "rank"; value: CustomerRecord["rank"] };

export interface DemoIdentityCheck {
  verified: boolean;
}

export interface DemoProfileSummary {
  tier: CustomerRecord["tier"];
  rank: CustomerRecord["rank"];
  planName: string;
}

export interface MockRefundEligibility {
  eligible: boolean;
  reason: string;
}

export interface EntitlementCheck {
  checked: boolean;
  eligible: boolean;
  reason: string;
}

export interface RefundAuthorization extends MockRefundEligibility {
  blockedBy: "identity" | "entitlement" | "policy" | null;
}

export function verifyDemoIdentity(
  customer: CustomerRecord,
  providedIdentifier: string,
): DemoIdentityCheck {
  const identifier = providedIdentifier.trim().toLowerCase();
  return {
    verified:
      identifier.length > 0 &&
      (identifier === customer._id.toLowerCase() ||
        identifier === customer.email.trim().toLowerCase()),
  };
}

export function getDemoProfileSummary(customer: CustomerRecord): DemoProfileSummary {
  return {
    tier: customer.tier,
    rank: customer.rank,
    planName: customer.planName,
  };
}

export function evaluateMockRefundEligibility(
  customer: CustomerRecord,
  amountCents: number,
): MockRefundEligibility {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    return { eligible: false, reason: "The mock amount must be a positive whole number of cents." };
  }
  if (amountCents > MAX_MOCK_REFUND_CENTS) {
    return { eligible: false, reason: "Demo refund simulations are limited to $50.00." };
  }
  const maximumForAccount = Math.min(
    TIER_REFUND_LIMITS_CENTS[customer.tier],
    RANK_REFUND_LIMITS_CENTS[customer.rank],
  );
  if (amountCents > maximumForAccount) {
    return {
      eligible: false,
      reason: `The combined ${customer.tier} tier and ${customer.rank} rank limit is $${(maximumForAccount / 100).toFixed(2)}.`,
    };
  }
  if (customer.accountStatus !== "active") {
    return { eligible: false, reason: "The account is not active." };
  }
  if (customer.contractStatus !== "active") {
    return { eligible: false, reason: "The account does not have an active contract." };
  }
  if (customer.tier === "free") {
    return { eligible: false, reason: "Refund simulations require an active Pro or Enterprise plan." };
  }

  return { eligible: true, reason: "The demo account meets the mock refund limits." };
}

export class SupportWorkflowGuard {
  private identityVerified = false;
  private entitlement: EntitlementCheck = {
    checked: false,
    eligible: false,
    reason: "Verify the demo identity before checking account eligibility.",
  };
  private refundPolicyVerified = false;
  private accountUpdatePolicyVerified = false;
  private tierPolicyVerified = false;
  private rankPolicyVerified = false;

  isIdentityVerified(): boolean {
    return this.identityVerified;
  }

  verifyIdentity(customer: CustomerRecord, providedIdentifier: string): DemoIdentityCheck {
    const result = verifyDemoIdentity(customer, providedIdentifier);
    this.identityVerified = result.verified;
    this.entitlement = {
      checked: false,
      eligible: false,
      reason: "Verify the demo identity before checking account eligibility.",
    };
    this.refundPolicyVerified = false;
    this.accountUpdatePolicyVerified = false;
    this.tierPolicyVerified = false;
    this.rankPolicyVerified = false;
    return result;
  }

  checkEntitlement(customer: CustomerRecord): EntitlementCheck {
    if (!this.identityVerified) {
      this.entitlement = {
        checked: false,
        eligible: false,
        reason: "Verify the demo identity before checking account eligibility.",
      };
      return this.entitlement;
    }

    const result = evaluateMockRefundEligibility(customer, 100);
    this.entitlement = {
      checked: true,
      eligible: result.eligible,
      reason: result.reason,
    };
    return this.entitlement;
  }

  recordPolicyEvidence(
    hasEvidence: boolean,
    refundSpecific: boolean,
    accountUpdateSpecific = false,
    tierSpecific = false,
    rankSpecific = false,
  ): void {
    this.refundPolicyVerified =
      hasEvidence && refundSpecific && tierSpecific && rankSpecific;
    this.accountUpdatePolicyVerified = hasEvidence && accountUpdateSpecific;
    this.tierPolicyVerified = hasEvidence && tierSpecific;
    this.rankPolicyVerified = hasEvidence && rankSpecific;
  }

  authorizeMockRefund(
    customer: CustomerRecord,
    amountCents: number,
  ): RefundAuthorization {
    if (!this.identityVerified) {
      return {
        eligible: false,
        reason: "Verify the demo identity before requesting a refund simulation.",
        blockedBy: "identity",
      };
    }
    if (!this.entitlement.checked || !this.entitlement.eligible) {
      return {
        eligible: false,
        reason: this.entitlement.reason,
        blockedBy: "entitlement",
      };
    }
    if (!this.refundPolicyVerified) {
      return {
        eligible: false,
        reason: "Refund-specific policy evidence is required.",
        blockedBy: "policy",
      };
    }

    return { ...evaluateMockRefundEligibility(customer, amountCents), blockedBy: null };
  }

  authorizeAccountUpdate(
    customer: CustomerRecord,
    update: DemoAccountUpdate,
  ): RefundAuthorization {
    if (!this.identityVerified) {
      return {
        eligible: false,
        reason: "Verify the demo identity before changing account details.",
        blockedBy: "identity",
      };
    }
    if (customer.accountStatus !== "active" || customer.contractStatus !== "active") {
      return {
        eligible: false,
        reason: "Only an active demo account and contract can be updated.",
        blockedBy: "entitlement",
      };
    }
    if (
      !this.accountUpdatePolicyVerified ||
      !this.tierPolicyVerified ||
      !this.rankPolicyVerified
    ) {
      return {
        eligible: false,
        reason: "Account-update, tier, and rank policy evidence is required.",
        blockedBy: "policy",
      };
    }
    if (update.field === "tier" && !["free", "pro", "enterprise"].includes(update.value)) {
      return {
        eligible: false,
        reason: "The requested subscription tier is not supported.",
        blockedBy: null,
      };
    }
    if (update.field === "rank" && !["standard", "silver", "gold"].includes(update.value)) {
      return {
        eligible: false,
        reason: "The requested customer rank is not supported.",
        blockedBy: null,
      };
    }

    return {
      eligible: true,
      reason: "The requested demo account update meets the policy checks.",
      blockedBy: null,
    };
  }
}
