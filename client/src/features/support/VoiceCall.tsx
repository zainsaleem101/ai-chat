import { Mic, MicOff, PhoneCall, PhoneOff } from "lucide-react";
import { useLiveKitSession } from "../livekit/useLiveKitSession";

export function VoiceCall() {
  const {
    isConnected,
    isStartingCall,
    isVoiceCallActive,
    isMicrophoneEnabled,
    agentState,
    startVoiceCall,
    endVoiceCall,
    toggleMicrophone,
  } = useLiveKitSession();

  if (!isVoiceCallActive) {
    return (
      <div className="voice-call-widget">
        <button
          type="button"
          onClick={() => void startVoiceCall()}
          disabled={isStartingCall}
          className="voice-start-button"
        >
          <PhoneCall aria-hidden="true" />
          {isStartingCall
            ? "Connecting..."
            : isConnected
              ? "Start voice call"
              : "Connect and call"}
        </button>
      </div>
    );
  }

  return (
    <div className="voice-active">
      <div className="voice-active-header">
        <span className="voice-live-label">
          <span className="voice-live-dot" />
          Call connected
        </span>
        <span className="voice-state-label">{agentState}</span>
      </div>

      <div className="voice-controls">
        <button
          aria-label={isMicrophoneEnabled ? "Mute microphone" : "Enable microphone"}
          aria-pressed={!isMicrophoneEnabled}
          type="button"
          onClick={() => void toggleMicrophone()}
          className={`voice-control ${isMicrophoneEnabled ? "" : "voice-control--muted"}`}
        >
          {isMicrophoneEnabled ? <Mic aria-hidden="true" /> : <MicOff aria-hidden="true" />}
          <span>{isMicrophoneEnabled ? "Mute" : "Unmute"}</span>
        </button>

        <button
          type="button"
          onClick={() => void endVoiceCall()}
          className="voice-control voice-control--end"
        >
          <PhoneOff aria-hidden="true" />
          <span>End call</span>
        </button>
      </div>
    </div>
  );
}
