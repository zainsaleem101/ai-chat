import { useEffect, useRef, useState } from "react";
import { useLiveKitSession } from "./useLiveKitSession";
import { useVoiceAudioLevels } from "./VoiceAudioLevelsContext";
import { VOICE_WAVEFORM_BAR_COUNT } from "./voiceAudioLevels";

const EMPTY_WAVEFORM = Array.from({ length: VOICE_WAVEFORM_BAR_COUNT }, () => 0);

export function VoiceActivityWaveform() {
  const { isVoiceCallActive } = useLiveKitSession();
  return isVoiceCallActive ? <ActiveVoiceActivityWaveform /> : null;
}

function ActiveVoiceActivityWaveform() {
  const audioLevels = useVoiceAudioLevels();
  const { isMicrophoneEnabled } = useLiveKitSession();
  const [smoothedWaveform, setSmoothedWaveform] = useState(EMPTY_WAVEFORM);
  const targetWaveformRef = useRef(EMPTY_WAVEFORM);
  const microphoneWaveform = isMicrophoneEnabled
    ? audioLevels.microphone
    : EMPTY_WAVEFORM;
  const assistantWaveform = audioLevels.assistant;
  const microphonePeak = Math.max(0, ...microphoneWaveform);
  const assistantPeak = Math.max(0, ...assistantWaveform);
  const isAssistantSpeaking = assistantPeak > 0.04;
  const isUserSpeaking = microphonePeak > 0.04;
  const isAssistantSource = assistantPeak > microphonePeak;
  const activeWaveform = isAssistantSource ? assistantWaveform : microphoneWaveform;
  useEffect(() => {
    targetWaveformRef.current = Array.from(
      { length: VOICE_WAVEFORM_BAR_COUNT },
      (_, index) => activeWaveform[index] ?? 0,
    );
  }, [activeWaveform]);

  useEffect(() => {
    let frameId = 0;
    let previousFrameTime = 0;
    const animate = (now: number) => {
      const elapsed = previousFrameTime
        ? Math.min(50, now - previousFrameTime)
        : 16;
      previousFrameTime = now;

      setSmoothedWaveform((previous) => {
        let changed = false;
        const next = previous.map((current, index) => {
          const target = targetWaveformRef.current[index] ?? 0;
          const timeConstant = target > current ? 75 : 160;
          const value =
            current + (target - current) * (1 - Math.exp(-elapsed / timeConstant));
          if (Math.abs(target - value) < 0.002) {
            changed ||= current !== target;
            return target;
          }
          changed ||= Math.abs(value - current) > 0.0005;
          return value;
        });
        return changed ? next : previous;
      });

      frameId = requestAnimationFrame(animate);
    };

    frameId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const activity = isAssistantSpeaking
    ? "Assistant speaking"
    : isUserSpeaking
      ? "You're speaking"
      : isMicrophoneEnabled
        ? "Listening"
        : "Microphone muted";
  const waveformClass = isAssistantSource
    ? "voice-activity-wave voice-activity-wave--assistant"
    : microphonePeak > 0
      ? "voice-activity-wave voice-activity-wave--user"
      : "voice-activity-wave";

  return (
    <div className="voice-activity-strip">
      <span className="voice-activity-title">Voice activity</span>
      <div
        className={waveformClass}
        role="img"
        aria-label={`${activity} waveform`}
      >
        {smoothedWaveform.map((amplitude, index) => (
          <span
            key={index}
            style={{
              height: `${Math.min(42, Math.round(3 + amplitude * 39))}px`,
              opacity: 0.45 + amplitude * 0.55,
            }}
          />
        ))}
      </div>
      <span className="voice-activity-state">{activity}</span>
    </div>
  );
}
