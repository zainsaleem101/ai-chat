import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Bot,
  Send,
  Sparkles,
  UserRound,
} from "lucide-react";
import type { ChatMessage } from "../../types/chat";
import { VoiceActivityWaveform } from "../livekit/VoiceActivityWaveform";

const SUGGESTED_PROMPTS = [
  "Where can I find my latest invoice?",
  "How do I update my account details?",
  "What does my support plan include?",
  "I need help with a billing question",
];

interface ConversationPanelProps {
  messages: ChatMessage[];
  isStreaming: boolean;
  isConnecting: boolean;
  error: string | null;
  roomName: string | null;
  onSendMessage: (message: string) => void;
}

export function ConversationPanel({
  messages,
  isStreaming,
  isConnecting,
  error,
  roomName,
  onSendMessage,
}: ConversationPanelProps) {
  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [messages]);

  const submitMessage = (message: string) => {
    const trimmed = message.trim();
    if (!trimmed || isStreaming) return;
    onSendMessage(trimmed);
    setInput("");
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    submitMessage(input);
  };

  return (
    <section className="conversation-card" aria-label="Support conversation">
      <header className="conversation-header">
        <div className="assistant-mark">
          <Sparkles aria-hidden="true" />
        </div>
        <div className="conversation-heading">
          <h2>Demo Temu Assistant</h2>
          <p>Customer support for the Demo Temu Store</p>
        </div>
        <div className="session-chip">
          {roomName ? "SESSION ACTIVE" : "ON DEMAND"}
        </div>
      </header>

      <VoiceActivityWaveform />

      <div className="messages-viewport" aria-label="Conversation messages">
        <div className="message-list" role="log" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty-state">
              <div className="empty-state-icon">
                <Bot aria-hidden="true" />
              </div>
              <h3>How can we help?</h3>
              <p>
                Ask a question or choose a suggestion to get your conversation
                started.
              </p>
              <div className="prompt-grid">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    className="prompt-button"
                    key={prompt}
                    onClick={() => setInput(prompt)}
                    type="button"
                  >
                    <span>{prompt}</span>
                    <ArrowUpRight aria-hidden="true" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => {
              const isUser = message.role === "user";
              return (
                <div
                  className={`message-row ${isUser ? "message-row--user" : "message-row--assistant"}`}
                  key={message.id}
                >
                  {!isUser && (
                    <div className="message-avatar" aria-hidden="true">
                      <Sparkles />
                    </div>
                  )}
                  <div
                    className={`message-body ${isUser ? "message-body--user" : ""}`}
                  >
                    <div className="message-meta">
                      {isUser ? "You" : "Demo Temu Assistant"}
                    </div>
                    <div
                      className={`message-bubble ${isUser ? "message-bubble--user" : ""}`}
                    >
                      {message.content}
                    </div>
                  </div>
                  {isUser && (
                    <div
                      className="message-avatar message-avatar--user"
                      aria-hidden="true"
                    >
                      <UserRound />
                    </div>
                  )}
                </div>
              );
            })
          )}
          {isStreaming && (
            <div
              className="typing-indicator"
              aria-label={
                isConnecting
                  ? "Connecting to support agent"
                  : "Demo Temu Assistant is responding"
              }
            >
              <span className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span>
                {isConnecting
                  ? "Connecting to support agent"
                  : "Demo Temu Assistant is responding"}
              </span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {error && (
          <div className="chat-error" role="alert">
            <AlertCircle aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <form className="message-composer" onSubmit={handleSubmit}>
        <div className="composer-box">
          <input
            aria-label="Message"
            autoComplete="off"
            className="composer-input"
            disabled={isStreaming}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Write a message..."
            value={input}
          />
          <button
            aria-label="Send message"
            className="send-button"
            disabled={isStreaming || !input.trim()}
            type="submit"
          >
            <Send aria-hidden="true" />
            <span className="send-button-label">Send</span>
          </button>
        </div>
        <div className="composer-hint">
          <span>Press Enter to send</span>
          <span>Text and voice transcripts appear here</span>
        </div>
      </form>
    </section>
  );
}
