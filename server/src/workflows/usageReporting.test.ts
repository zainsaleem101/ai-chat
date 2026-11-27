import assert from "node:assert/strict";
import test from "node:test";
import { summarizeModelUsage } from "./usageReporting";

test("usage reporting totals model usage and estimates cost only with configured rates", () => {
  const usage = [
    {
      type: "llm_usage",
      provider: "openai",
      model: "gpt-demo",
      inputTokens: 1_000_000,
      outputTokens: 500_000,
    },
    {
      type: "stt_usage",
      provider: "deepgram",
      model: "nova-demo",
      audioDurationMs: 60_000,
    },
    {
      type: "tts_usage",
      provider: "cartesia",
      model: "sonic-demo",
      charactersCount: 1_000_000,
      audioDurationMs: 60_000,
    },
  ] as const;

  const withoutRates = summarizeModelUsage([...usage]);
  assert.equal(withoutRates.assistantInputTokens, 1_000_000);
  assert.equal(withoutRates.assistantOutputTokens, 500_000);
  assert.equal(withoutRates.voiceInputDurationMs, 60_000);
  assert.equal(withoutRates.generatedSpeechCharacters, 1_000_000);
  assert.equal(withoutRates.estimatedCostUsd, null);

  const withRates = summarizeModelUsage([...usage], {
    LLM_INPUT_USD_PER_MILLION_TOKENS: "1",
    LLM_OUTPUT_USD_PER_MILLION_TOKENS: "2",
    STT_USD_PER_MINUTE: "0.5",
    TTS_USD_PER_MILLION_CHARACTERS: "3",
  });
  assert.equal(withRates.estimatedCostUsd, 5.5);
  assert.equal(JSON.stringify(withRates).includes("openai"), false);
  assert.equal(JSON.stringify(withRates).includes("deepgram"), false);
  assert.equal(JSON.stringify(withRates).includes("cartesia"), false);
});
