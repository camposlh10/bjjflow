import { create } from 'zustand';

/** Values a finished live recording hands to the sheet. */
export type CheckInPrefill = {
  sessionType: string;
  durationMinutes: number;
  date: Date;
  /** Saving clears the recording it came from; the form then opens full screen. */
  fromRecording: boolean;
  /** Exact recorded time, shown at the top of the full-screen form. */
  elapsedMs?: number;
};

/** Lets any screen open the "Registrar treino" sheet that lives on the tab bar. */
export const useCheckInSheet = create<{
  visible: boolean;
  prefill: CheckInPrefill | null;
  /** Used directly as onPress, so it takes no arguments. */
  open: () => void;
  openWith: (prefill: CheckInPrefill) => void;
  close: () => void;
}>((set) => ({
  visible: false,
  prefill: null,
  open: () => set({ visible: true, prefill: null }),
  openWith: (prefill) => set({ visible: true, prefill }),
  close: () => set({ visible: false, prefill: null }),
}));
