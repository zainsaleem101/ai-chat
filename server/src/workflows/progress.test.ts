import assert from "node:assert/strict";
import test from "node:test";
import { executeWorkflowStep, type WorkflowProgressEvent } from "./progress";

test("workflow steps publish actual start and completion with elapsed time", async () => {
  const events: WorkflowProgressEvent[] = [];
  let currentTime = 100;
  const value = await executeWorkflowStep({
    traceId: "trace-1",
    turnId: "turn-1",
    stepId: "identity",
    label: "Verify demo identity",
    publish: async (event) => {
      events.push(event);
    },
    operation: async () => {
      currentTime = 130;
      return { value: true, status: "completed", detail: "Identity verified." };
    },
    now: () => currentTime,
  });

  assert.equal(value, true);
  assert.deepEqual(
    events.map(({ status, durationMs }) => ({ status, durationMs })),
    [{ status: "started", durationMs: undefined }, { status: "completed", durationMs: 30 }],
  );
  assert.equal(events[0].traceId, events[1].traceId);
  assert.notEqual(events[0].eventId, events[1].eventId);
});

test("failed workflow steps emit failure and preserve the original error", async () => {
  const events: WorkflowProgressEvent[] = [];
  const failure = new Error("database unavailable");

  await assert.rejects(
    executeWorkflowStep({
      traceId: "trace-1",
      turnId: "turn-1",
      stepId: "entitlement",
      label: "Check account eligibility",
      publish: async (event) => {
        events.push(event);
      },
      operation: async () => {
        throw failure;
      },
    }),
    failure,
  );

  assert.equal(events.at(-1)?.status, "failed");
  assert.equal(events.at(-1)?.detail?.includes("database unavailable"), false);
});
