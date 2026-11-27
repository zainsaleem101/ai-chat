import type { VoiceAudioLevels } from "./sessionTypes";

export const VOICE_WAVEFORM_BAR_COUNT = 24;

const EMPTY_WAVEFORM = () => Array.from({ length: VOICE_WAVEFORM_BAR_COUNT }, () => 0);

export class VoiceAudioLevelStore {
  private snapshot: VoiceAudioLevels = {
    microphone: EMPTY_WAVEFORM(),
    assistant: EMPTY_WAVEFORM(),
  };
  private listeners = new Set<() => void>();

  readonly getSnapshot = () => this.snapshot;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly publish = (next: VoiceAudioLevels) => {
    const microphone = this.normalizeWaveform(next.microphone);
    const assistant = this.normalizeWaveform(next.assistant);
    if (
      !this.hasMeaningfulChange(this.snapshot.microphone, microphone) &&
      !this.hasMeaningfulChange(this.snapshot.assistant, assistant)
    ) {
      return;
    }

    this.snapshot = { microphone, assistant };
    for (const listener of this.listeners) listener();
  };

  private normalizeWaveform(levels: number[]) {
    return Array.from({ length: VOICE_WAVEFORM_BAR_COUNT }, (_, index) => {
      const level = levels[index] ?? 0;
      return Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
    });
  }

  private hasMeaningfulChange(previous: number[], next: number[]) {
    return next.some((level, index) => {
      const previousLevel = previous[index] ?? 0;
      return level === 0
        ? previousLevel !== 0
        : Math.abs(previousLevel - level) >= 0.002;
    });
  }
}
