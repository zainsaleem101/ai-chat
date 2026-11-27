import { CircleHelp, Headphones } from "lucide-react";
import { VoiceCall } from "./VoiceCall";

interface ContextRailProps {
  isConnected: boolean;
  isConnecting: boolean;
  isVoiceCallActive: boolean;
  agentState: string;
}

export function ContextRail({
  isConnected,
  isConnecting,
  isVoiceCallActive,
  agentState,
}: ContextRailProps) {
  return (
    <aside className="context-rail" aria-label="Conversation tools">
      <section className="rail-card">
        <div className="rail-card-heading">
          <div className="rail-icon">
            <Headphones aria-hidden="true" />
          </div>
          <div>
            <h2>Voice support</h2>
            <p>Talk instead of typing</p>
          </div>
        </div>
        <VoiceCall />
        <p className="voice-call-note">
          Live call transcripts are added to this conversation.
        </p>
      </section>

      <section className="rail-card">
        <div className="rail-card-heading">
          <div className="rail-icon">
            <CircleHelp aria-hidden="true" />
          </div>
          <div>
            <h2>Assistant status</h2>
            <p>Connection and agent status</p>
          </div>
        </div>
        <div
          className={`connection-indicator ${isConnected ? "connection-indicator--connected" : ""}`}
        >
          <span className="connection-dot" />
          <span>
            {isConnecting ? "Connecting" : isConnected ? "Connected" : "Not connected"}
          </span>
        </div>
        <div className="session-detail">
          <span>Agent state</span>
          <code>
            {agentState === "listening"
              ? isVoiceCallActive
                ? "Listening for speech"
                : "Ready for text or voice"
              : agentState}
          </code>
        </div>
        <p className="metrics-empty">
          Your typed and voice conversations stay together.
        </p>
      </section>
    </aside>
  );
}
