import { createHash } from "node:crypto";
import { connectToMongo } from "../customers/customerRepository";
import type { CustomerRecord } from "../customers/customer";
import { sanitizeTicketText } from "../support/supportRepository";
import { MockAction, type MockActionRecord } from "./mockAction";
import { evaluateMockRefundEligibility } from "./supportWorkflow";

export interface MockRefundResult {
  actionId: string;
  amountCents: number;
  status: "simulated";
  moneyMoved: false;
  duplicate: boolean;
}

export function createMockActionId(
  customerId: string,
  roomName: string,
  amountCents: number,
  summary: string,
): string {
  const digest = createHash("sha256")
    .update(
      `${customerId}\n${roomName}\nrefund_simulation\n${amountCents}\n${summary.toLowerCase()}`,
    )
    .digest("hex");
  return `mock-action-${digest}`;
}

export async function simulateMockRefund(
  uri: string,
  roomName: string,
  customer: CustomerRecord,
  amountCents: number,
  summary: string,
): Promise<MockRefundResult> {
  const eligibility = evaluateMockRefundEligibility(customer, amountCents);
  if (!eligibility.eligible) {
    throw new Error(eligibility.reason);
  }

  const safeSummary = sanitizeTicketText(summary, 500);
  if (!safeSummary) {
    throw new Error("A mock refund requires a non-empty reason.");
  }

  await connectToMongo(uri);

  const actionId = createMockActionId(customer._id, roomName, amountCents, safeSummary);
  const existingAction = await MockAction.findById(actionId).lean<MockActionRecord>().exec();
  if (existingAction) {
    return {
      actionId: existingAction._id,
      amountCents: existingAction.amountCents,
      status: existingAction.status,
      moneyMoved: existingAction.moneyMoved,
      duplicate: true,
    };
  }

  let action: MockActionRecord | null;
  let duplicate = false;
  try {
    action = await MockAction.findOneAndUpdate(
      { _id: actionId },
      {
        $setOnInsert: {
          _id: actionId,
          customerId: customer._id,
          roomName,
          actionType: "refund_simulation",
          amountCents,
          summary: safeSummary,
          status: "simulated",
          moneyMoved: false,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    )
      .lean<MockActionRecord>()
      .exec();
  } catch (error) {
    if (!isDuplicateKeyError(error)) throw error;
    action = await MockAction.findById(actionId).lean<MockActionRecord>().exec();
    duplicate = true;
  }

  if (!action) {
    throw new Error("MongoDB did not return the mock action record.");
  }

  return {
    actionId: action._id,
    amountCents: action.amountCents,
    status: action.status,
    moneyMoved: action.moneyMoved,
    duplicate,
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}
