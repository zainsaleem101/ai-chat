import assert from "node:assert/strict";
import test from "node:test";
import { createMockActionId } from "./mockActionRepository";

test("mock action idempotency key is stable for the same room and normalized reason", () => {
  const first = createMockActionId("customer-1", "room-1", 2_500, "Order arrived damaged");
  assert.equal(
    createMockActionId("customer-1", "room-1", 2_500, "order arrived damaged"),
    first,
  );
  assert.notEqual(
    createMockActionId("customer-1", "room-2", 2_500, "order arrived damaged"),
    first,
  );
  assert.notEqual(
    createMockActionId("customer-1", "room-1", 2_600, "order arrived damaged"),
    first,
  );
});
