import type {
  ModelLatencySummary,
  SupportObservabilityEvent,
  UsageSummary,
  WorkflowProgressEvent,
} from "./sessionTypes";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseWorkflowEvent(value: unknown): WorkflowProgressEvent | null {
  if (!isRecord(value)) return null;
  if (
    value.type !== "support.workflow" ||
    value.version !== 1 ||
    !isString(value.eventId) ||
    !isString(value.traceId) ||
    !isString(value.turnId) ||
    !isString(value.promptVersion) ||
    !isString(value.stepId) ||
    !isString(value.label) ||
    !isFiniteNumber(value.timestamp) ||
    !["started", "completed", "blocked", "escalated", "failed"].includes(
      String(value.status),
    )
  ) {
    return null;
  }

  const event: WorkflowProgressEvent = {
    type: "support.workflow",
    version: 1,
    eventId: value.eventId,
    traceId: value.traceId,
    turnId: value.turnId,
    promptVersion: value.promptVersion.slice(0, 100),
    stepId: value.stepId,
    label: value.label,
    status: value.status as WorkflowProgressEvent["status"],
    timestamp: value.timestamp,
  };
  if (isFiniteNumber(value.durationMs) && value.durationMs >= 0) {
    event.durationMs = value.durationMs;
  }
  if (isString(value.detail)) event.detail = value.detail.slice(0, 300);
  if (Array.isArray(value.sources)) {
    event.sources = value.sources.flatMap((source): NonNullable<WorkflowProgressEvent["sources"]> => {
      if (
        !isRecord(source) ||
        !isString(source.title) ||
        !isString(source.section) ||
        !isString(source.source) ||
        !isFiniteNumber(source.score)
      ) {
        return [];
      }
      return [{
        title: source.title.slice(0, 120),
        section: source.section.slice(0, 120),
        source: source.source.slice(0, 300),
        score: source.score,
      }];
    }).slice(0, 10);
  }
  return event;
}

function parseUsageSummary(value: unknown): UsageSummary | null {
  if (
    !isRecord(value) ||
    !isFiniteNumber(value.assistantInputTokens) ||
    !isFiniteNumber(value.assistantOutputTokens) ||
    !isFiniteNumber(value.voiceInputDurationMs) ||
    !isFiniteNumber(value.generatedSpeechCharacters) ||
    !isFiniteNumber(value.generatedSpeechDurationMs) ||
    (value.estimatedCostUsd !== null && !isFiniteNumber(value.estimatedCostUsd))
  ) {
    return null;
  }
  return {
    assistantInputTokens: value.assistantInputTokens,
    assistantOutputTokens: value.assistantOutputTokens,
    voiceInputDurationMs: value.voiceInputDurationMs,
    generatedSpeechCharacters: value.generatedSpeechCharacters,
    generatedSpeechDurationMs: value.generatedSpeechDurationMs,
    estimatedCostUsd: value.estimatedCostUsd,
  };
}

function parseLatency(value: unknown): ModelLatencySummary | null {
  if (
    !isRecord(value) ||
    !["assistant", "voice-input", "voice-output"].includes(String(value.category)) ||
    !isFiniteNumber(value.durationMs)
  ) {
    return null;
  }
  const metric: ModelLatencySummary = {
    category: value.category as ModelLatencySummary["category"],
    durationMs: value.durationMs,
  };
  if (isFiniteNumber(value.firstResponseMs)) metric.firstResponseMs = value.firstResponseMs;
  if (isFiniteNumber(value.inputTokens)) metric.inputTokens = value.inputTokens;
  if (isFiniteNumber(value.outputTokens)) metric.outputTokens = value.outputTokens;
  if (isFiniteNumber(value.audioDurationMs)) metric.audioDurationMs = value.audioDurationMs;
  return metric;
}

function parseObservabilityEvent(value: unknown): SupportObservabilityEvent | null {
  if (
    !isRecord(value) ||
    value.type !== "support.observability" ||
    value.version !== 1 ||
    !isString(value.eventId) ||
    !isString(value.traceId) ||
    !isString(value.promptVersion) ||
    !isFiniteNumber(value.timestamp) ||
    !isFiniteNumber(value.errorCount)
  ) {
    return null;
  }
  const usage = parseUsageSummary(value.usage);
  if (!usage) return null;
  const latestMetric =
    value.latestMetric === null ? null : parseLatency(value.latestMetric);
  if (value.latestMetric !== null && !latestMetric) return null;
  return {
    type: "support.observability",
    version: 1,
    eventId: value.eventId,
    traceId: value.traceId,
    promptVersion: value.promptVersion.slice(0, 100),
    timestamp: value.timestamp,
    usage,
    latestMetric,
    errorCount: value.errorCount,
  };
}

export function parseSupportSessionEvent(text: string):
  | { kind: "workflow"; event: WorkflowProgressEvent }
  | { kind: "observability"; event: SupportObservabilityEvent }
  | null {
  try {
    const value: unknown = JSON.parse(text);
    const workflow = parseWorkflowEvent(value);
    if (workflow) return { kind: "workflow", event: workflow };
    const observability = parseObservabilityEvent(value);
    if (observability) return { kind: "observability", event: observability };
    return null;
  } catch {
    return null;
  }
}
