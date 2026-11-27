import { useEffect, useMemo } from "react";
import {
  RoomAudioRenderer,
  useAudioWaveform,
  useIsSpeaking,
  useLocalParticipant,
  useRoomContext,
  useTranscriptions,
  useVoiceAssistant,
} from "@livekit/components-react";
import { LocalAudioTrack } from "livekit-client";
import type { ChatMessage } from "../../types/chat";
import type {
  RoomControls,
  RoomStatus,
  SupportObservabilityEvent,
  VoiceAudioLevels,
  WorkflowProgressEvent,
} from "./sessionTypes";
import { parseSupportSessionEvent } from "./supportEvents";
import { VOICE_WAVEFORM_BAR_COUNT } from "./voiceAudioLevels";

const WORKFLOW_TOPIC = "support.progress";
const OBSERVABILITY_TOPIC = "support.observability";

interface SupportTextStreamReader {
  readAll(): Promise<string>;
}

interface LiveKitRoomBridgeProps {
  onControls: (controls: RoomControls | null) => void;
  onStatus: (status: RoomStatus) => void;
  onAudioLevels: (levels: VoiceAudioLevels) => void;
  onTranscription: (message: ChatMessage) => void;
  onWorkflowProgress: (event: WorkflowProgressEvent) => void;
  onObservability: (event: SupportObservabilityEvent) => void;
  onUserActivity: () => void;
  onUserSpeakingChange: (isSpeaking: boolean) => void;
}

const AUDIO_WAVEFORM_OPTIONS = {
  barCount: VOICE_WAVEFORM_BAR_COUNT,
  volMultiplier: 2,
  updateInterval: 33,
};

interface VoiceAudioLevelTrackerProps {
  microphoneTrack: LocalAudioTrack | undefined;
  assistantTrack: ReturnType<typeof useVoiceAssistant>["audioTrack"];
  isMicrophoneEnabled: boolean;
  onAudioLevels: (levels: VoiceAudioLevels) => void;
}

function VoiceAudioLevelTracker({
  microphoneTrack,
  assistantTrack,
  isMicrophoneEnabled,
  onAudioLevels,
}: VoiceAudioLevelTrackerProps) {
  const { bars: microphoneBars } = useAudioWaveform(
    microphoneTrack,
    AUDIO_WAVEFORM_OPTIONS,
  );
  const { bars: assistantBars } = useAudioWaveform(
    assistantTrack,
    AUDIO_WAVEFORM_OPTIONS,
  );

  useEffect(() => {
    onAudioLevels({
      microphone: isMicrophoneEnabled && microphoneTrack ? microphoneBars : [],
      assistant: assistantTrack ? assistantBars : [],
    });
  }, [
    assistantBars,
    assistantTrack,
    isMicrophoneEnabled,
    microphoneBars,
    microphoneTrack,
    onAudioLevels,
  ]);

  useEffect(
    () => () => onAudioLevels({ microphone: [], assistant: [] }),
    [onAudioLevels],
  );

  return null;
}

export function LiveKitRoomBridge({
  onControls,
  onStatus,
  onAudioLevels,
  onTranscription,
  onWorkflowProgress,
  onObservability,
  onUserActivity,
  onUserSpeakingChange,
}: LiveKitRoomBridgeProps) {
  const room = useRoomContext();
  const { isMicrophoneEnabled, localParticipant, microphoneTrack } =
    useLocalParticipant();
  const isLocalSpeaking = useIsSpeaking(localParticipant);
  const { state, audioTrack } = useVoiceAssistant();
  const transcriptions = useTranscriptions();
  const localAudioTrack =
    microphoneTrack?.track instanceof LocalAudioTrack
      ? microphoneTrack.track
      : undefined;

  const controls = useMemo<RoomControls>(
    () => ({
      sendText: async (text, topic) => {
        await room.localParticipant.sendText(text, { topic });
      },
      setMicrophoneEnabled: async (enabled) => {
        await localParticipant.setMicrophoneEnabled(enabled);
      },
    }),
    [localParticipant, room],
  );

  useEffect(() => {
    onControls(controls);
    return () => onControls(null);
  }, [controls, onControls]);

  useEffect(() => {
    onStatus({ microphoneEnabled: isMicrophoneEnabled, agentState: String(state) });
  }, [isMicrophoneEnabled, onStatus, state]);

  useEffect(() => {
    onUserSpeakingChange(isLocalSpeaking);
  }, [isLocalSpeaking, onUserSpeakingChange]);

  useEffect(() => {
    for (const transcription of transcriptions) {
      if (!transcription.text.trim()) continue;

      const attributes = transcription.streamInfo.attributes;
      const isUserSpeech =
        transcription.participantInfo.identity === localParticipant.identity ||
        (microphoneTrack !== undefined &&
          attributes?.["lk.transcribed_track_id"] === microphoneTrack.trackSid);
      const segmentId = attributes?.["lk.segment_id"];

      if (isUserSpeech) onUserActivity();
      onTranscription({
        id:
          isUserSpeech && segmentId
            ? `voice-user-${localParticipant.identity}-${segmentId}`
            : `voice-${transcription.streamInfo.id}`,
        role: isUserSpeech ? "user" : "assistant",
        content: transcription.text,
      });
    }
  }, [
    localParticipant.identity,
    microphoneTrack,
    onTranscription,
    onUserActivity,
    transcriptions,
  ]);

  useEffect(() => {
    const handleSessionEvent = (
      kind: "workflow" | "observability",
      reader: SupportTextStreamReader,
    ) => {
      void reader
        .readAll()
        .then((text) => {
          const parsed = parseSupportSessionEvent(text);
          if (!parsed) {
            console.warn("Ignored malformed support-session event.");
            return;
          }
          if (parsed.kind !== kind) return;
          if (parsed.kind === "workflow") onWorkflowProgress(parsed.event);
          else onObservability(parsed.event);
        })
        .catch(() => {
          console.warn("Could not read a support-session event.");
        });
    };
    const workflowHandler = (reader: SupportTextStreamReader) =>
      handleSessionEvent("workflow", reader);
    const observabilityHandler = (reader: SupportTextStreamReader) =>
      handleSessionEvent("observability", reader);

    room.registerTextStreamHandler(WORKFLOW_TOPIC, workflowHandler);
    room.registerTextStreamHandler(OBSERVABILITY_TOPIC, observabilityHandler);
    return () => {
      room.unregisterTextStreamHandler(WORKFLOW_TOPIC);
      room.unregisterTextStreamHandler(OBSERVABILITY_TOPIC);
    };
  }, [onObservability, onWorkflowProgress, room]);

  return (
    <>
      <RoomAudioRenderer />
      <VoiceAudioLevelTracker
        microphoneTrack={localAudioTrack}
        assistantTrack={audioTrack}
        isMicrophoneEnabled={isMicrophoneEnabled}
        onAudioLevels={onAudioLevels}
      />
    </>
  );
}
