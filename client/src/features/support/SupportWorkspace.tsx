import { Activity, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useLiveKitSession } from "../livekit/useLiveKitSession";
import { ContextRail } from "./ContextRail";
import { ConversationPanel } from "./ConversationPanel";
import { ObservabilityDrawer } from "./ObservabilityDrawer";
import { Sidebar } from "./Sidebar";

export function SupportWorkspace() {
  const {
    demoCustomer,
    isLoadingDemoCustomer,
    messages,
    workflowEvents,
    observability,
    lastFirstResponseMs,
    isStreaming,
    isConnecting,
    isConnected,
    isVoiceCallActive,
    agentState,
    error,
    roomName,
    sendMessage,
  } = useLiveKitSession();
  const [isObservabilityOpen, setIsObservabilityOpen] = useState(false);

  const connectionLabel = isConnecting
    ? "Connecting..."
    : isConnected
      ? "Assistant connected"
      : "Connects when you send a message";

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="main-panel">
        <header className="topbar">
          <div>
            <div className="topbar-eyebrow">Workspace / Support</div>
            <h1>Conversations</h1>
          </div>
          <div className="topbar-actions">
            <button
              aria-expanded={isObservabilityOpen}
              className="observability-toggle"
              onClick={() => setIsObservabilityOpen((isOpen) => !isOpen)}
              type="button"
            >
              <Activity aria-hidden="true" />
              <span>Observability</span>
              {workflowEvents.length > 0 && (
                <span className="observability-count">{workflowEvents.length}</span>
              )}
            </button>
            <div className="topbar-session">
              <ShieldCheck aria-hidden="true" />
              <div className="topbar-session-copy">
                <span>
                  {isLoadingDemoCustomer
                    ? "Loading demo account..."
                    : demoCustomer
                      ? `Signed in as ${demoCustomer.name}`
                      : "Demo account unavailable"}
                </span>
                <small>{connectionLabel}</small>
                {demoCustomer && (
                  <small>
                    {demoCustomer.tier} tier | {demoCustomer.rank} rank
                  </small>
                )}
              </div>
            </div>
          </div>
        </header>

        <div className="work-area">
          <ConversationPanel
            error={error}
            isConnecting={isConnecting}
            isStreaming={isStreaming}
            messages={messages}
            onSendMessage={(message) => void sendMessage(message)}
            roomName={roomName}
          />
          <ContextRail
            agentState={agentState}
            isConnected={isConnected}
            isConnecting={isConnecting}
            isVoiceCallActive={isVoiceCallActive}
          />
        </div>
      </main>
      <ObservabilityDrawer
        events={workflowEvents}
        firstResponseMs={lastFirstResponseMs}
        observability={observability}
        onClose={() => setIsObservabilityOpen(false)}
        open={isObservabilityOpen}
      />
    </div>
  );
}
