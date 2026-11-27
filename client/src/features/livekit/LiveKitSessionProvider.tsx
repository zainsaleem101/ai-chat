import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { LiveKitRoom } from "@livekit/components-react";
import type { ChatMessage } from "../../types/chat";
import type { DemoCustomerProfile } from "../../types/customer";
import {
  LiveKitSessionContext,
  type LiveKitSessionValue,
} from "./LiveKitSessionContext";
import { VoiceAudioLevelsContext } from "./VoiceAudioLevelsContext";
import { LiveKitRoomBridge } from "./LiveKitRoomBridge";
import type {
  RoomConnection,
  RoomControls,
  RoomStatus,
  SupportObservabilityEvent,
  WorkflowProgressEvent,
} from "./sessionTypes";
import { VoiceAudioLevelStore } from "./voiceAudioLevels";

const SERVER_URL = (
  import.meta.env.VITE_SERVER_URL ??
  (import.meta.env.DEV ? "http://localhost:4000" : "")
).replace(/\/$/, "");
const CHAT_TOPIC = "lk.chat";
const VOICE_CONTROL_TOPIC = "support.voice-control";
const SESSION_IDLE_TIMEOUT_MS = 60_000;
const AGENT_READY_TIMEOUT_MS = 20_000;

interface ReadyWaiter {
  resolve: () => void;
  reject: (error: Error) => void;
}

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function fetchDemoCustomer(signal: AbortSignal): Promise<DemoCustomerProfile> {
  const response = await fetch(`${SERVER_URL}/api/demo-customer/me`, { signal });
  const responseBody: unknown = await response.json().catch(() => null);
  const data =
    responseBody !== null && typeof responseBody === "object"
      ? (responseBody as Record<string, unknown>)
      : {};

  if (!response.ok) {
    throw new Error(
      typeof data.error === "string" ? data.error : "Could not load the demo account.",
    );
  }

  const customer =
    data.customer !== null && typeof data.customer === "object"
      ? (data.customer as Record<string, unknown>)
      : {};
  if (
    typeof customer.id !== "string" ||
    typeof customer.name !== "string" ||
    !["free", "pro", "enterprise"].includes(String(customer.tier)) ||
    !["standard", "silver", "gold"].includes(String(customer.rank)) ||
    typeof customer.planName !== "string" ||
    !["active", "expired", "none"].includes(String(customer.contractStatus)) ||
    !["active", "suspended"].includes(String(customer.accountStatus))
  ) {
    throw new Error("The server returned an invalid demo account.");
  }

  return {
    id: customer.id,
    name: customer.name,
    tier: customer.tier as DemoCustomerProfile["tier"],
    rank: customer.rank as DemoCustomerProfile["rank"],
    planName: customer.planName,
    contractStatus: customer.contractStatus as DemoCustomerProfile["contractStatus"],
    accountStatus: customer.accountStatus as DemoCustomerProfile["accountStatus"],
  };
}

export function LiveKitSessionProvider({ children }: { children: ReactNode }) {
  const [audioLevelStore] = useState(() => new VoiceAudioLevelStore());
  const [demoCustomer, setDemoCustomer] = useState<DemoCustomerProfile | null>(null);
  const [isLoadingDemoCustomer, setIsLoadingDemoCustomer] = useState(true);
  const [connection, setConnection] = useState<RoomConnection | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowProgressEvent[]>([]);
  const [observability, setObservability] = useState<SupportObservabilityEvent | null>(null);
  const [lastFirstResponseMs, setLastFirstResponseMs] = useState<number | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isAwaitingReply, setIsAwaitingReply] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [isVoiceCallActive, setIsVoiceCallActive] = useState(false);
  const [isMicrophoneEnabled, setIsMicrophoneEnabled] = useState(false);
  const [isStartingCall, setIsStartingCall] = useState(false);
  const [agentState, setAgentState] = useState("disconnected");
  const [error, setError] = useState<string | null>(null);

  const controlsRef = useRef<RoomControls | null>(null);
  const connectedRef = useRef(false);
  const agentReadyRef = useRef(false);
  const connectionPromiseRef = useRef<Promise<void> | null>(null);
  const readyWaiterRef = useRef<ReadyWaiter | null>(null);
  const readyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const replyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idleTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closingForInactivityRef = useRef(false);
  const userSpeakingRef = useRef(false);
  const pendingResponseAtRef = useRef<number | null>(null);
  const demoCustomerPromiseRef = useRef<Promise<DemoCustomerProfile> | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const customerPromise = fetchDemoCustomer(controller.signal);
    demoCustomerPromiseRef.current = customerPromise;

    void customerPromise
      .then((customer) => {
        if (active) setDemoCustomer(customer);
      })
      .catch((customerError: unknown) => {
        if (active) {
          setError(`Unable to load the demo account: ${getErrorMessage(customerError, "Unknown error")}`);
        }
      })
      .finally(() => {
        if (active) setIsLoadingDemoCustomer(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (demoCustomerPromiseRef.current === customerPromise) {
        demoCustomerPromiseRef.current = null;
      }
    };
  }, []);

  const clearReplyTimeout = useCallback(() => {
    if (replyTimeoutRef.current) {
      clearTimeout(replyTimeoutRef.current);
      replyTimeoutRef.current = null;
    }
  }, []);

  const clearIdleTimeout = useCallback(() => {
    if (idleTimeoutRef.current) {
      clearTimeout(idleTimeoutRef.current);
      idleTimeoutRef.current = null;
    }
  }, []);

  const clearReadyTimeout = useCallback(() => {
    if (readyTimeoutRef.current) {
      clearTimeout(readyTimeoutRef.current);
      readyTimeoutRef.current = null;
    }
  }, []);

  const resolveReadyWaiter = useCallback(() => {
    if (!connectedRef.current || !agentReadyRef.current || !controlsRef.current) return;

    const waiter = readyWaiterRef.current;
    if (!waiter) return;
    readyWaiterRef.current = null;
    clearReadyTimeout();
    waiter.resolve();
  }, [clearReadyTimeout]);

  const handleUserActivity = useCallback(() => {
    if (!connectedRef.current) return;

    clearIdleTimeout();
    const closeSessionIfIdle = () => {
      if (!connectedRef.current) return;
      if (userSpeakingRef.current) {
        idleTimeoutRef.current = setTimeout(closeSessionIfIdle, SESSION_IDLE_TIMEOUT_MS);
        return;
      }

      closingForInactivityRef.current = true;
      connectedRef.current = false;
      agentReadyRef.current = false;
      userSpeakingRef.current = false;
      controlsRef.current = null;
      setConnection(null);
      setIsConnected(false);
      setIsVoiceCallActive(false);
      setIsMicrophoneEnabled(false);
      setIsAwaitingReply(false);
      setAgentState("disconnected");
      clearReplyTimeout();
      clearReadyTimeout();
      setError(
        "Session closed after 1 minute of inactivity. Send a message or start a voice call to reconnect.",
      );
    };
    idleTimeoutRef.current = setTimeout(closeSessionIfIdle, SESSION_IDLE_TIMEOUT_MS);
  }, [clearIdleTimeout, clearReadyTimeout, clearReplyTimeout]);

  const handleUserSpeakingChange = useCallback(
    (isSpeaking: boolean) => {
      const wasSpeaking = userSpeakingRef.current;
      userSpeakingRef.current = isSpeaking;
      if (isSpeaking !== wasSpeaking) handleUserActivity();
    },
    [handleUserActivity],
  );

  useEffect(
    () => () => {
      clearReplyTimeout();
      clearIdleTimeout();
      clearReadyTimeout();
    },
    [clearIdleTimeout, clearReadyTimeout, clearReplyTimeout],
  );

  const upsertMessage = useCallback((message: ChatMessage) => {
    setMessages((previous) => {
      const index = previous.findIndex((existing) => existing.id === message.id);
      if (index === -1) return [...previous, message];
      if (
        previous[index].role === message.role &&
        previous[index].content === message.content
      ) {
        return previous;
      }

      const updated = [...previous];
      updated[index] = message;
      return updated;
    });
  }, []);

  const handleTranscription = useCallback(
    (message: ChatMessage) => {
      if (message.role === "user" && pendingResponseAtRef.current === null) {
        pendingResponseAtRef.current = Date.now();
      }
      upsertMessage(message);
      if (message.role === "assistant") {
        if (pendingResponseAtRef.current !== null) {
          setLastFirstResponseMs(Date.now() - pendingResponseAtRef.current);
          pendingResponseAtRef.current = null;
        }
        clearReplyTimeout();
        setIsAwaitingReply(false);
      }
    },
    [clearReplyTimeout, upsertMessage],
  );

  const handleWorkflowProgress = useCallback((event: WorkflowProgressEvent) => {
    setWorkflowEvents((previous) => [...previous, event].slice(-100));
    if (event.stepId === "account-update" && event.status === "completed") {
      void fetchDemoCustomer(new AbortController().signal)
        .then(setDemoCustomer)
        .catch((error: unknown) => {
          setError(getErrorMessage(error, "Could not refresh the demo account."));
        });
    }
  }, []);

  const handleObservability = useCallback((event: SupportObservabilityEvent) => {
    setObservability(event);
  }, []);

  const handleRoomControls = useCallback(
    (controls: RoomControls | null) => {
      controlsRef.current = controls;
      if (!controls) agentReadyRef.current = false;
      resolveReadyWaiter();
    },
    [resolveReadyWaiter],
  );

  const handleRoomStatus = useCallback(
    (status: RoomStatus) => {
      setIsMicrophoneEnabled(status.microphoneEnabled);
      setAgentState(status.agentState);
      if (
        status.agentState === "idle" ||
        status.agentState === "listening" ||
        status.agentState === "thinking" ||
        status.agentState === "speaking"
      ) {
        agentReadyRef.current = true;
        resolveReadyWaiter();
      }
    },
    [resolveReadyWaiter],
  );

  const handleConnected = useCallback(() => {
    closingForInactivityRef.current = false;
    connectedRef.current = true;
    setIsConnected(true);
    handleUserActivity();
    resolveReadyWaiter();
  }, [handleUserActivity, resolveReadyWaiter]);

  const rejectConnection = useCallback((message: string) => {
    const wasConnected = connectedRef.current;
    const wasClosedForInactivity = closingForInactivityRef.current;
    closingForInactivityRef.current = false;
    clearIdleTimeout();
    clearReadyTimeout();
    connectedRef.current = false;
    agentReadyRef.current = false;
    userSpeakingRef.current = false;
    controlsRef.current = null;
    setIsConnected(false);
    setIsVoiceCallActive(false);
    setIsMicrophoneEnabled(false);
    setAgentState("disconnected");
    setConnection(null);

    const waiter = readyWaiterRef.current;
    readyWaiterRef.current = null;
    waiter?.reject(new Error(message));

    if (!wasClosedForInactivity && (wasConnected || connectionPromiseRef.current)) {
      setError(message);
    }
  }, [clearIdleTimeout, clearReadyTimeout]);

  const ensureConnected = useCallback(async () => {
    const customerPromise = demoCustomerPromiseRef.current;
    if (!customerPromise) {
      throw new Error("The demo account has not loaded.");
    }
    await customerPromise;

    if (connectedRef.current && agentReadyRef.current && controlsRef.current) return;
    if (connectionPromiseRef.current) return connectionPromiseRef.current;

    setIsConnecting(true);
    setError(null);

    const connectPromise = (async () => {
      const response = await fetch(`${SERVER_URL}/api/livekit/token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const responseBody: unknown = await response.json();
      const data =
        responseBody !== null && typeof responseBody === "object"
          ? (responseBody as Record<string, unknown>)
          : {};

      if (!response.ok) {
        throw new Error("The support session request was rejected.");
      }
      if (
        typeof data.token !== "string" ||
        typeof data.url !== "string" ||
        typeof data.roomName !== "string"
      ) {
        throw new Error("The server returned an invalid support session.");
      }

      const ready = new Promise<void>((resolve, reject) => {
        readyWaiterRef.current = { resolve, reject };
        readyTimeoutRef.current = setTimeout(() => {
          rejectConnection(
            "The support assistant is taking too long to connect. Please try again.",
          );
        }, AGENT_READY_TIMEOUT_MS);
      });
      setWorkflowEvents([]);
      setObservability(null);
      setLastFirstResponseMs(null);
      pendingResponseAtRef.current = null;
      setConnection({ token: data.token, url: data.url, roomName: data.roomName });
      await ready;
    })();

    connectionPromiseRef.current = connectPromise;
    try {
      await connectPromise;
    } catch (connectionError) {
      console.error("Could not connect the support session.", connectionError);
      rejectConnection("Could not connect to the support assistant. Please try again.");
      throw connectionError;
    } finally {
      if (connectionPromiseRef.current === connectPromise) {
        connectionPromiseRef.current = null;
      }
      setIsConnecting(false);
    }
  }, [rejectConnection]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isSending || isAwaitingReply) return;

      upsertMessage({ id: crypto.randomUUID(), role: "user", content: trimmed });
      setError(null);
      pendingResponseAtRef.current = Date.now();
      setIsSending(true);
      setIsAwaitingReply(true);

      try {
        await ensureConnected();
        const controls = controlsRef.current;
        if (!controls) {
          throw new Error("The support connection is not ready.");
        }
        clearReplyTimeout();
        replyTimeoutRef.current = setTimeout(() => {
          setIsAwaitingReply(false);
          pendingResponseAtRef.current = null;
          setError("The support assistant did not reply. Please try again.");
        }, 30_000);
        await controls.sendText(trimmed, CHAT_TOPIC);
        handleUserActivity();
      } catch (sendError) {
        console.error("Could not send the support message.", sendError);
        clearReplyTimeout();
        pendingResponseAtRef.current = null;
        setIsAwaitingReply(false);
        setError("Could not send your message. Please try again.");
      } finally {
        setIsSending(false);
      }
    },
    [
      clearReplyTimeout,
      ensureConnected,
      handleUserActivity,
      isAwaitingReply,
      isSending,
      upsertMessage,
    ],
  );

  const startVoiceCall = useCallback(async () => {
    setIsStartingCall(true);
    setError(null);
    let microphoneStarted = false;
    try {
      await ensureConnected();
      const controls = controlsRef.current;
      if (!controls) throw new Error("The support connection is not ready.");

      await controls.setMicrophoneEnabled(true);
      microphoneStarted = true;
      await controls.sendText("start_voice_call", VOICE_CONTROL_TOPIC);
      handleUserActivity();
      setIsVoiceCallActive(true);
    } catch (callError) {
      if (microphoneStarted) {
        try {
          await controlsRef.current?.setMicrophoneEnabled(false);
        } catch (cleanupError) {
          console.error("Could not reset the microphone after call startup failed.", cleanupError);
        }
      }
      console.error("Could not start the voice call.", callError);
      setError("Could not start the voice call. Check microphone permissions and try again.");
    } finally {
      setIsStartingCall(false);
    }
  }, [ensureConnected, handleUserActivity]);

  const endVoiceCall = useCallback(async () => {
    try {
      const controls = controlsRef.current;
      if (controls) {
        await controls.setMicrophoneEnabled(false);
        await controls.sendText("end_voice_call", VOICE_CONTROL_TOPIC);
        handleUserActivity();
      }
      setIsVoiceCallActive(false);
    } catch (callError) {
      console.error("Could not end the voice call.", callError);
      setError("Could not end the voice call. Please try again.");
    }
  }, [handleUserActivity]);

  const toggleMicrophone = useCallback(async () => {
    try {
      const controls = controlsRef.current;
      if (!controls) throw new Error("The support connection is not ready.");
      await controls.setMicrophoneEnabled(!isMicrophoneEnabled);
      handleUserActivity();
    } catch (microphoneError) {
      console.error("Could not change microphone state.", microphoneError);
      setError("Could not change microphone settings. Please try again.");
    }
  }, [handleUserActivity, isMicrophoneEnabled]);

  const contextValue = useMemo<LiveKitSessionValue>(
    () => ({
      demoCustomer,
      isLoadingDemoCustomer,
      messages,
      workflowEvents,
      observability,
      lastFirstResponseMs,
      isStreaming: isSending || isAwaitingReply,
      isConnecting,
      isConnected,
      isVoiceCallActive,
      isMicrophoneEnabled,
      isStartingCall,
      agentState,
      error,
      roomName: connection?.roomName ?? null,
      sendMessage,
      startVoiceCall,
      endVoiceCall,
      toggleMicrophone,
    }),
    [
      agentState,
      connection?.roomName,
      demoCustomer,
      endVoiceCall,
      error,
      isAwaitingReply,
      isConnecting,
      isConnected,
      isMicrophoneEnabled,
      isLoadingDemoCustomer,
      isSending,
      isStartingCall,
      isVoiceCallActive,
      messages,
      workflowEvents,
      observability,
      lastFirstResponseMs,
      sendMessage,
      startVoiceCall,
      toggleMicrophone,
    ],
  );

  return (
    <VoiceAudioLevelsContext.Provider value={audioLevelStore}>
      <LiveKitSessionContext.Provider value={contextValue}>
        {children}
        {connection && (
          <LiveKitRoom
            serverUrl={connection.url}
            token={connection.token}
            connect={true}
            audio={false}
            onConnected={handleConnected}
            onError={(roomError) => {
              console.error("Support session connection failed.", roomError);
              rejectConnection("The support connection failed. Please try again.");
            }}
            onMediaDeviceFailure={(failure, kind) => {
              const device =
                kind === "audioinput" ? "Microphone" : kind ?? "Media device";
              setError(
                `${device} unavailable (${failure ?? "unknown error"}). Check browser permissions.`,
              );
            }}
            onDisconnected={(reason) => {
              if (reason !== undefined) {
                console.info("Support session ended.", reason);
              }
              rejectConnection("The support session ended.");
            }}
          >
            <LiveKitRoomBridge
              onControls={handleRoomControls}
              onStatus={handleRoomStatus}
              onAudioLevels={audioLevelStore.publish}
              onTranscription={handleTranscription}
              onWorkflowProgress={handleWorkflowProgress}
              onObservability={handleObservability}
              onUserActivity={handleUserActivity}
              onUserSpeakingChange={handleUserSpeakingChange}
            />
          </LiveKitRoom>
        )}
      </LiveKitSessionContext.Provider>
    </VoiceAudioLevelsContext.Provider>
  );
}
