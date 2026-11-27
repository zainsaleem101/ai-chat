import { Activity, CircleAlert, X } from "lucide-react";
import type {
  SupportObservabilityEvent,
  WorkflowProgressEvent,
} from "../livekit/sessionTypes";

interface ObservabilityDrawerProps {
  open: boolean;
  events: WorkflowProgressEvent[];
  observability: SupportObservabilityEvent | null;
  firstResponseMs: number | null;
  onClose: () => void;
}

function formatDuration(durationMs: number | undefined): string {
  if (durationMs === undefined) return "In progress";
  if (durationMs < 1_000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1_000).toFixed(2)} s`;
}

function formatTimestamp(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(timestamp);
}

export function ObservabilityDrawer({
  open,
  events,
  observability,
  firstResponseMs,
  onClose,
}: ObservabilityDrawerProps) {
  if (!open) return null;

  const usage = observability?.usage;
  const latestMetric = observability?.latestMetric;
  const recentEvents = [...events].reverse().slice(0, 20);
  const promptVersion =
    observability?.promptVersion ?? [...events].reverse().find((event) => event.promptVersion)?.promptVersion;
  const latestSources =
    [...events].reverse().find((event) => event.sources && event.sources.length > 0)?.sources ?? [];

  return (
    <div className="observability-backdrop" onMouseDown={onClose}>
      <aside
        aria-label="Session observability"
        aria-modal="true"
        className="observability-drawer"
        onMouseDown={(event) => event.stopPropagation()}
        role="dialog"
      >
        <header className="observability-header">
          <div className="observability-title">
            <Activity aria-hidden="true" />
            <div>
              <h2>Session observability</h2>
              <p>Live workflow and model metrics</p>
            </div>
          </div>
          <button
            aria-label="Close observability drawer"
            className="observability-close"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" />
          </button>
        </header>

        <div className="observability-content">
          <section className="observability-section">
            <h3>Trace</h3>
            <div className="observability-stat-row">
              <span>Trace ID</span>
              <code>{observability?.traceId ?? events.at(-1)?.traceId ?? "Waiting for session"}</code>
            </div>
            <div className="observability-stat-row">
              <span>Prompt version</span>
              <strong>{promptVersion ?? "—"}</strong>
            </div>
            <div className="observability-stat-row">
              <span>First visible reply</span>
              <strong>{firstResponseMs === null ? "—" : formatDuration(firstResponseMs)}</strong>
            </div>
            <div className="observability-stat-row">
              <span>Reported model errors</span>
              <strong>{observability?.errorCount ?? "—"}</strong>
            </div>
          </section>

          <section className="observability-section">
            <h3>Usage and cost</h3>
            <div className="observability-stat-row">
              <span>Assistant tokens</span>
              <strong>
                {usage
                  ? `${usage.assistantInputTokens.toLocaleString()} in · ${usage.assistantOutputTokens.toLocaleString()} out`
                  : "Waiting for usage"}
              </strong>
            </div>
            <div className="observability-stat-row">
              <span>Voice activity</span>
              <strong>
                {usage
                  ? `${(usage.voiceInputDurationMs / 1_000).toFixed(1)} s input · ${usage.generatedSpeechCharacters.toLocaleString()} generated characters`
                  : "—"}
              </strong>
            </div>
            <div className="observability-stat-row">
              <span>Estimated cost (USD)</span>
              <strong>
                {usage?.estimatedCostUsd === null || usage === undefined
                  ? "Unavailable — configure rates"
                  : `$${usage.estimatedCostUsd.toFixed(6)}`}
              </strong>
            </div>
            {latestMetric && (
              <div className="observability-stat-row">
                <span>
                  Latest{" "}
                  {{
                    assistant: "assistant response",
                    "voice-input": "voice input",
                    "voice-output": "voice response",
                  }[latestMetric.category]}{" "}
                  time
                </span>
                <strong>
                  {formatDuration(latestMetric.durationMs)}
                  {latestMetric.firstResponseMs === undefined
                    ? ""
                    : ` · initial output ${formatDuration(latestMetric.firstResponseMs)}`}
                </strong>
              </div>
            )}
          </section>

          {latestSources.length > 0 && (
            <section className="observability-section">
              <h3>Support policy sources</h3>
              <ul className="observability-sources">
                {latestSources.map((source, index) => (
                  <li key={`${source.source}-${source.section}-${index}`}>
                    <strong>{source.title}</strong>
                    <span>{source.section} · score {source.score.toFixed(3)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="observability-section">
            <h3>Workflow timeline</h3>
            {recentEvents.length === 0 ? (
              <p className="observability-empty">
                Workflow steps appear here when the agent uses real tools.
              </p>
            ) : (
              <ol className="observability-timeline">
                {recentEvents.map((event) => (
                  <li
                    className={`observability-event observability-event--${event.status}`}
                    key={event.eventId}
                  >
                    <span className="observability-event-marker" />
                    <div className="observability-event-copy">
                      <div>
                        <strong>{event.label}</strong>
                        <span className="observability-event-status">{event.status}</span>
                      </div>
                      {event.detail && <p>{event.detail}</p>}
                      <small>
                        {formatTimestamp(event.timestamp)}
                        {event.durationMs === undefined ? "" : ` · ${formatDuration(event.durationMs)}`}
                      </small>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <p className="observability-note">
            <CircleAlert aria-hidden="true" />
            Cost is an estimate based on configured rates. This demo stores only
            session-level metrics; it does not persist traces.
          </p>
        </div>
      </aside>
    </div>
  );
}
