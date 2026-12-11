import { create } from 'zustand';

/** Something another app shared into BJJ Flow, waiting for the "Salvar na biblioteca" screen. */
export type SharedVideo =
  | { kind: 'link'; url: string; title?: string | null }
  | { kind: 'file'; uri: string; name: string; mimeType: string; durationMs?: number | null }
  | { kind: 'unsupported' };

type State = {
  pending: SharedVideo | null;
  receive: (item: SharedVideo) => void;
  clear: () => void;
};

/**
 * Kept in memory until the save screen can show it, so a share that arrives while
 * signed out opens right after signing in.
 */
export const useShareInbox = create<State>((set) => ({
  pending: null,
  receive: (item) => set({ pending: item }),
  clear: () => set({ pending: null }),
}));
