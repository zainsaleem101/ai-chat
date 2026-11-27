import { createContext, useContext, useSyncExternalStore } from "react";
import type { VoiceAudioLevelStore } from "./voiceAudioLevels";

export const VoiceAudioLevelsContext = createContext<VoiceAudioLevelStore | null>(null);

export function useVoiceAudioLevels() {
  const store = useContext(VoiceAudioLevelsContext);
  if (!store) {
    throw new Error("Voice audio levels are not available in this component.");
  }

  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
