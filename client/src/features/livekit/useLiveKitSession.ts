import { useContext } from "react";
import { LiveKitSessionContext } from "./LiveKitSessionContext";

export function useLiveKitSession() {
  const context = useContext(LiveKitSessionContext);
  if (!context) {
    throw new Error("The support session is not available in this component.");
  }
  return context;
}
