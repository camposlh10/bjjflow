import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';

const KEY = 'bjjflow.recording';

/**
 * A live session being timed, Strava-style. Only timestamps are kept (and saved),
 * so the clock stays right while the phone is locked or the app is closed:
 * elapsed = (pausedAt ?? now) − startedAt − pausedMs.
 */
export type Recording = {
  startedAt: number;
  /** Set while paused. */
  pausedAt: number | null;
  /** Total time spent paused before the current pause. */
  pausedMs: number;
  sessionType: string;
};

type State = {
  recording: Recording | null;
  /** Whether the full-screen recorder is showing (vs minimized to the pill). */
  screenOpen: boolean;
  hydrated: boolean;
  openScreen: () => void;
  closeScreen: () => void;
  start: (sessionType: string) => void;
  pause: () => void;
  resume: () => void;
  setType: (sessionType: string) => void;
  clear: () => void;
  hydrate: () => Promise<void>;
};

function persist(recording: Recording | null) {
  (recording ? AsyncStorage.setItem(KEY, JSON.stringify(recording)) : AsyncStorage.removeItem(KEY)).catch(
    () => undefined,
  );
}

/** Keeps the lock-screen notification in step (lazy import: that module imports this one). */
function notify(recording: Recording | null, askIfNeeded = false) {
  void import('../notifications/recordingNotification')
    .then((n) => (recording ? n.showRecordingNotification(recording, askIfNeeded) : n.clearRecordingNotification()))
    .catch(() => undefined);
}

export function elapsedMs(r: Recording, now = Date.now()): number {
  return Math.max(0, (r.pausedAt ?? now) - r.startedAt - r.pausedMs);
}

/** 1:05:09 / 05:09 */
export function formatElapsed(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const useRecording = create<State>((set, get) => {
  const update = (recording: Recording | null, askIfNeeded = false) => {
    set({ recording });
    persist(recording);
    notify(recording, askIfNeeded);
  };
  return {
    recording: null,
    screenOpen: false,
    hydrated: false,
    openScreen: () => set({ screenOpen: true }),
    closeScreen: () => set({ screenOpen: false }),
    // Starting is when the notification permission is asked for, if it never was.
    start: (sessionType) => update({ startedAt: Date.now(), pausedAt: null, pausedMs: 0, sessionType }, true),
    pause: () => {
      const r = get().recording;
      if (r && r.pausedAt == null) update({ ...r, pausedAt: Date.now() });
    },
    resume: () => {
      const r = get().recording;
      if (r && r.pausedAt != null) update({ ...r, pausedMs: r.pausedMs + (Date.now() - r.pausedAt), pausedAt: null });
    },
    setType: (sessionType) => {
      const r = get().recording;
      if (r) update({ ...r, sessionType });
    },
    clear: () => update(null),
    hydrate: async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        const r = raw ? (JSON.parse(raw) as Recording) : null;
        const recording = r && typeof r.startedAt === 'number' ? r : null;
        set({ recording, hydrated: true });
        // Put the notification back (or clear a stale one) after the app was closed.
        notify(recording);
      } catch {
        set({ hydrated: true });
      }
    },
  };
});
