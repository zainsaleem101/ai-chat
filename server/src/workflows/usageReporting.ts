import { randomUUID } from "node:crypto";
import type { AgentMetrics, ModelUsage } from "@livekit/agents";
import { SUPPORT_PROMPT_VERSION } from "./progress";

export interface UsageSummary {
  assistantInputTokens: number;
  assistantOutputTokens: number;
  voiceInputDurationMs: number;
  generatedSpeechCharacters: number;
  generatedSpeechDurationMs: number;
  estimatedCostUsd: number | null;
}

export interface ModelLatencySummary {
  category: "assistant" | "voice-input" | "voice-output";
  durationMs: number;
  firstResponseMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  audioDurationMs?: number;
}

export interface SupportObservabilityEvent {
  type: "support.observability";
  version: 1;
  eventId: string;
  traceId: string;
  promptVersion: string;
  timestamp: number;
  usage: UsageSummary;
  latestMetric: ModelLatencySummary | null;
  errorCount: number;
}

export function summarizeModelMetric(metric: AgentMetrics): ModelLatencySummary | null {
  if (metric.type === "llm_metrics") {
    return {
      category: "assistant",
      durationMs: metric.durationMs,
      firstResponseMs: metric.ttftMs,
      inputTokens: metric.promptTokens,
      outputTokens: metric.completionTokens,
    };
  }
  if (metric.type === "stt_metrics") {
    return {
      category: "voice-input",
      durationMs: metric.durationMs,
      audioDurationMs: metric.audioDurationMs,
      inputTokens: metric.inputTokens,
      outputTokens: metric.outputTokens,
    };
  }
  if (metric.type === "tts_metrics") {
    return {
      category: "voice-output",
      durationMs: metric.durationMs,
      firstResponseMs: metric.ttfbMs,
      audioDurationMs: metric.audioDurationMs,
      inputTokens: metric.inputTokens,
      outputTokens: metric.outputTokens,
    };
  }
  return null;
}

export function createSupportObservabilityEvent(
  traceId: string,
  usage: UsageSummary,
  latestMetric: ModelLatencySummary | null,
  errorCount: number,
  timestamp = Date.now(),
): SupportObservabilityEvent {
  return {
    type: "support.observability",
    version: 1,
    eventId: randomUUID(),
    traceId,
    promptVersion: SUPPORT_PROMPT_VERSION,
    timestamp,
    usage,
    latestMetric,
    errorCount,
  };
}

function configuredRate(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const rate = Number(value);
  return Number.isFinite(rate) && rate >= 0 ? rate : null;
}

export function summarizeModelUsage(
  modelUsage: Array<Partial<ModelUsage>>,
  env: NodeJS.ProcessEnv = process.env,
): UsageSummary {
  const summary: UsageSummary = {
    assistantInputTokens: 0,
    assistantOutputTokens: 0,
    voiceInputDurationMs: 0,
    generatedSpeechCharacters: 0,
    generatedSpeechDurationMs: 0,
    estimatedCostUsd: null,
  };
  let hasUsage = false;
  let cost = 0;
  let ratesAvailable = true;
  const llmInputRate = configuredRate(env.LLM_INPUT_USD_PER_MILLION_TOKENS);
  const llmOutputRate = configuredRate(env.LLM_OUTPUT_USD_PER_MILLION_TOKENS);
  const ttsCharacterRate = configuredRate(env.TTS_USD_PER_MILLION_CHARACTERS);
  const sttMinuteRate = configuredRate(env.STT_USD_PER_MINUTE);

  for (const usage of modelUsage) {
    if (usage.type === "llm_usage") {
      const inputTokens = usage.inputTokens ?? 0;
      const outputTokens = usage.outputTokens ?? 0;
      summary.assistantInputTokens += inputTokens;
      summary.assistantOutputTokens += outputTokens;
      if (inputTokens > 0) {
        hasUsage = true;
        if (llmInputRate === null) ratesAvailable = false;
        else cost += (inputTokens / 1_000_000) * llmInputRate;
      }
      if (outputTokens > 0) {
        hasUsage = true;
        if (llmOutputRate === null) ratesAvailable = false;
        else cost += (outputTokens / 1_000_000) * llmOutputRate;
      }
    } else if (usage.type === "stt_usage") {
      const durationMs = usage.audioDurationMs ?? 0;
      summary.voiceInputDurationMs += durationMs;
      if (durationMs > 0) {
        hasUsage = true;
        if (sttMinuteRate === null) ratesAvailable = false;
        else cost += (durationMs / 60_000) * sttMinuteRate;
      }
    } else if (usage.type === "tts_usage") {
      const characters = usage.charactersCount ?? 0;
      summary.generatedSpeechCharacters += characters;
      summary.generatedSpeechDurationMs += usage.audioDurationMs ?? 0;
      if (characters > 0) {
        hasUsage = true;
        if (ttsCharacterRate === null) ratesAvailable = false;
        else cost += (characters / 1_000_000) * ttsCharacterRate;
      }
    }
  }

  summary.estimatedCostUsd = hasUsage && ratesAvailable ? Number(cost.toFixed(6)) : null;
  return summary;
}
