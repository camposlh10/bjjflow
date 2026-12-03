import { api } from './client';
import type { PublicGymPost } from './posts';
import { offlineWrite, type Queued } from '../offline/write';

export type FeedBelt = {
  slug: string;
  name: string;
  namePt: string;
  colorHex: string;
  stripes: number;
};

export type FeedAuthor = {
  id: number;
  username: string | null;
  displayName: string;
  pro: boolean;
  avatarUrl: string | null;
  belt: FeedBelt | null;
};

export type FeedSubmission = { submission: string; direction: 'HIT' | 'CONCEDED'; count: number };

/** One public training session, rendered Strava-style on the Comunidade feed. */
export type FeedItem = {
  checkInId: number;
  author: FeedAuthor;
  sessionType: string | null;
  durationMinutes: number | null;
  date: string;
  createdAt: string;
  notes: string | null;
  photoUrl: string | null;
  landed: number;
  conceded: number;
  submissions: FeedSubmission[];
  likeCount: number;
  commentCount: number;
  shareCount: number;
  likedByMe: boolean;
};

export type FeedComment = {
  id: number;
  author: FeedAuthor;
  content: string;
  createdAt: string;
};

/** A page of the feed plus the cursor for the next (older) page (null = end). */
export type FeedPage = {
  items: FeedItem[];
  nextCursor: number | null;
  /** Global feed only: gyms' public posts from the same stretch of time as items. */
  gymPosts?: PublicGymPost[];
};

/** 'all' = every public session; 'following' = people you follow, plus you ("Seguindo"). */
export type FeedScope = 'all' | 'following';

export async function getCommunityFeed(cursor?: number, scope: FeedScope = 'all'): Promise<FeedPage> {
  const { data } = await api.get<FeedPage | FeedItem[]>('/feed', { params: { cursor, limit: 20, scope } });
  // Tolerate the older array response shape (pre-pagination backend) during rollout.
  if (Array.isArray(data)) return { items: data, nextCursor: null };
  return data;
}

/** One person's public sessions, newest first (the Treinos tab of their profile). */
export async function getUserFeed(userId: number, cursor?: number): Promise<FeedPage> {
  const { data } = await api.get<FeedPage>(`/feed/users/${userId}`, { params: { cursor, limit: 10 } });
  return data;
}

/** One session as the profile's weekly chart and month calendar need it. */
export type TrainingDay = { date: string; durationMinutes: number | null; sessionType: string | null };

/**
 * Someone's sessions since a local date (the server looks back 120 days at most), oldest
 * first. Your own include private sessions; anyone else's only public ones.
 */
export async function getUserTrainingDays(userId: number, from: string): Promise<TrainingDay[]> {
  const { data } = await api.get<TrainingDay[]>(`/feed/users/${userId}/days`, { params: { from } });
  return data;
}

export async function toggleFeedLike(checkInId: number): Promise<{ liked: boolean; likeCount: number } | Queued> {
  return offlineWrite<{ liked: boolean; likeCount: number }>({ method: 'post', url: `/feed/${checkInId}/like`, label: 'offline.label.like', invalidate: [['communityFeed']] });
}

export async function shareFeedItem(checkInId: number): Promise<{ shareCount: number } | Queued> {
  return offlineWrite<{ shareCount: number }>({ method: 'post', url: `/feed/${checkInId}/share`, label: 'offline.label.share', invalidate: [['communityFeed']] });
}

export async function getFeedComments(checkInId: number): Promise<FeedComment[]> {
  const { data } = await api.get<FeedComment[]>(`/feed/${checkInId}/comments`);
  return data;
}

export async function addFeedComment(checkInId: number, content: string): Promise<FeedComment | Queued> {
  return offlineWrite<FeedComment>({ method: 'post', url: `/feed/${checkInId}/comments`, data: { content }, label: 'offline.label.comment', invalidate: [['feedComments'], ['communityFeed']] });
}
