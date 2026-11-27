import assert from "node:assert/strict";
import test from "node:test";
import {
  sanitizeTicketText,
  selectSupporterForTicket,
} from "./supportRepository";
import type { SupporterRecord } from "./supporter";

const supporters: SupporterRecord[] = [
  {
    _id: "supporter-a",
    name: "Jamie Patel",
    email: "jamie@example.test",
    team: "Customer Care",
    timeZone: "America/New_York",
    skills: ["orders", "shipping", "general"],
    active: true,
  },
  {
    _id: "supporter-b",
    name: "Taylor Reed",
    email: "taylor@example.test",
    team: "Customer Care",
    timeZone: "America/Los_Angeles",
    skills: ["orders", "general"],
    active: true,
  },
];

test("support ticket assignment chooses a skilled supporter with the lightest load", () => {
  const assignee = selectSupporterForTicket(
    supporters,
    [{ assignedSupporterId: "supporter-a" }],
    "orders",
  );

  assert.equal(assignee?._id, "supporter-b");
});

test("support ticket assignment falls back to an active generalist", () => {
  const assignee = selectSupporterForTicket(
    [
      { ...supporters[0], active: false },
      supporters[1],
    ],
    [],
    "shipping",
  );

  assert.equal(assignee?._id, "supporter-b");
});

test("support ticket assignment returns null when no supporter is active", () => {
  const assignee = selectSupporterForTicket(
    supporters.map((supporter) => ({ ...supporter, active: false })),
    [],
    "orders",
  );

  assert.equal(assignee, null);
});

test("ticket summaries redact credentials and strip control characters", () => {
  assert.equal(
    sanitizeTicketText("Password: secret123\r\norder is delayed", 100),
    "Password [redacted] order is delayed",
  );
  assert.equal(
    sanitizeTicketText("key=sk_test_12345678901234567890", 100),
    "key=[credential redacted]",
  );
});
