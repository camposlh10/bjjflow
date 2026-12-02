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
  shareTraining: (item: FeedItem) => void;
  shareProgress: () => void;
  close: () => void;
}>((set) => ({
  target: null,
  shareTraining: (item) => set({ target: { kind: 'training', item } }),
  shareProgress: () => set({ target: { kind: 'progress' } }),
  close: () => set({ target: null }),
}));
