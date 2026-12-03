import { create } from 'zustand';

import type { FeedItem } from '../api/feed';

/** What the share sheet is showing: one of your trainings, or your progress. */
export type ShareTarget = { kind: 'training'; item: FeedItem } | { kind: 'progress' };

/**
 * Opens the Strava-style share sheet (a picture of your numbers to post on a story)
 * from anywhere: it lives once, on the tab bar.
 */
export const useShareCard = create<{
  target: ShareTarget | null;
  /** A training just saved, offered for sharing (TrainingSavedPrompt shows it). */
  offer: { item: FeedItem; queued: boolean; key: number } | null;
  shareTraining: (item: FeedItem) => void;
  shareProgress: () => void;
  close: () => void;
  offerShare: (item: FeedItem, queued: boolean) => void;
  dismissOffer: () => void;
}>((set) => ({
  target: null,
  offer: null,
  shareTraining: (item) => set({ target: { kind: 'training', item }, offer: null }),
  shareProgress: () => set({ target: { kind: 'progress' } }),
  close: () => set({ target: null }),
  offerShare: (item, queued) => set((s) => ({ offer: { item, queued, key: (s.offer?.key ?? 0) + 1 } })),
  dismissOffer: () => set({ offer: null }),
}));
