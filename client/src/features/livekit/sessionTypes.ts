export interface RoomConnection {
  token: string;
  url: string;
  roomName: string;
}

export interface RoomControls {
  sendText: (text: string, topic: string) => Promise<void>;
  setMicrophoneEnabled: (enabled: boolean) => Promise<void>;
}

export interface RoomStatus {
  microphoneEnabled: boolean;
  agentState: string;
}

export interface VoiceAudioLevels {
  microphone: number[];
  assistant: number[];
}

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
