import { createContext } from "react";
import type { ChatMessage } from "../../types/chat";
import type { DemoCustomerProfile } from "../../types/customer";
import type {
  SupportObservabilityEvent,
  WorkflowProgressEvent,
} from "./sessionTypes";

export interface LiveKitSessionValue {
  demoCustomer: DemoCustomerProfile | null;
  isLoadingDemoCustomer: boolean;
  messages: ChatMessage[];
  workflowEvents: WorkflowProgressEvent[];
  observability: SupportObservabilityEvent | null;
  lastFirstResponseMs: number | null;
  isStreaming: boolean;
  isConnecting: boolean;
  isConnected: boolean;
  isVoiceCallActive: boolean;
  isMicrophoneEnabled: boolean;
  isStartingCall: boolean;
  agentState: string;
  error: string | null;
  roomName: string | null;
  sendMessage: (text: string) => Promise<void>;
  startVoiceCall: () => Promise<void>;
  endVoiceCall: () => Promise<void>;
  toggleMicrophone: () => Promise<void>;
}

export const LiveKitSessionContext = createContext<LiveKitSessionValue | null>(null);
