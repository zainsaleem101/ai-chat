import { LiveKitSessionProvider } from "./features/livekit/LiveKitSessionProvider";
import { SupportWorkspace } from "./features/support/SupportWorkspace";

export default function App() {
  return (
    <LiveKitSessionProvider>
      <SupportWorkspace />
    </LiveKitSessionProvider>
  );
}
