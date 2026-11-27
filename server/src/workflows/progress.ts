import { randomUUID } from "node:crypto";

export const SUPPORT_PROMPT_VERSION = "support-agent-v2";

export type WorkflowEventStatus =
  | "started"
  | "completed"
  | "blocked"
  | "escalated"
  | "failed";

export interface WorkflowProgressEvent {
  type: "support.workflow";
  version: 1;
  eventId: string;
  traceId: string;
  turnId: string;
  promptVersion: string;
  stepId: string;
  label: string;
  status: WorkflowEventStatus;
  timestamp: number;
  durationMs?: number;
  detail?: string;
  sources?: Array<{
    title: string;
    section: string;
    source: string;
    score: number;
  }>;
}

export interface WorkflowStepResult<T> {
  value: T;
  status: Exclude<WorkflowEventStatus, "started" | "failed">;
  detail?: string;
  sources?: WorkflowProgressEvent["sources"];
}

export type WorkflowEventPublisher = (
  event: WorkflowProgressEvent,
) => Promise<void>;

export async function executeWorkflowStep<T>(
  {
    traceId,
    turnId,
    stepId,
    label,
    publish,
    operation,
    now = Date.now,
  }: {
    traceId: string;
    turnId: string;
    stepId: string;
    label: string;
    publish: WorkflowEventPublisher;
    operation: () => Promise<WorkflowStepResult<T>>;
    now?: () => number;
  },
): Promise<T> {
  const startedAt = now();
  await publish({
    type: "support.workflow",
    version: 1,
    eventId: randomUUID(),
    traceId,
    turnId,
    promptVersion: SUPPORT_PROMPT_VERSION,
    stepId,
    label,
    status: "started",
    timestamp: startedAt,
  });

  try {
    const result = await operation();
    await publish({
      type: "support.workflow",
      version: 1,
      eventId: randomUUID(),
      traceId,
      turnId,
      promptVersion: SUPPORT_PROMPT_VERSION,
      stepId,
      label,
      status: result.status,
      timestamp: now(),
      durationMs: Math.max(0, now() - startedAt),
      ...(result.detail ? { detail: result.detail } : {}),
      ...(result.sources ? { sources: result.sources } : {}),
    });
    return result.value;
  } catch (error) {
    await publish({
      type: "support.workflow",
      version: 1,
      eventId: randomUUID(),
      traceId,
      turnId,
      promptVersion: SUPPORT_PROMPT_VERSION,
      stepId,
      label,
      status: "failed",
      timestamp: now(),
      durationMs: Math.max(0, now() - startedAt),
      detail: "This step failed. The agent must not report it as successful.",
    });
    throw error;
  }
}
