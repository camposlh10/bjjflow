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
  /** Absent from older servers. */
  title?: string | null;
  notes: string | null;
  photoUrl: string | null;
  landed: number;
  conceded: number;
  submissions: FeedSubmission[];
  likeCount: number;
  commentCount: number;
  shareCount: number;
  likedByMe: boolean;
  /** The fields below are absent from older servers. */
  /** Whether you follow the author (false on your own). */
  followingAuthor?: boolean;
  repostCount?: number;
  repostedByMe?: boolean;
  /** Up to two people who liked it, people you follow first ("Curtido por ..."). */
  likedBy?: FeedAuthor[];
  /** On "Seguindo": someone you follow reposted it. */
  repostedBy?: FeedAuthor | null;
  repostedAt?: string | null;
};

/** One row of the "Curtidas" / "Reposts" list. */
export type FeedPerson = { person: FeedAuthor; followedByMe: boolean; me: boolean };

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
  /** "Seguindo" only: reposts by people you follow, from the same stretch of time (sort by repostedAt). */
  reposts?: FeedItem[];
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

export async function toggleFeedRepost(checkInId: number): Promise<{ reposted: boolean; repostCount: number }> {
  const { data } = await api.post<{ reposted: boolean; repostCount: number }>(`/feed/${checkInId}/repost`);
  return data;
}

/** Who liked it, newest first. */
export async function getFeedLikers(checkInId: number): Promise<FeedPerson[]> {
  const { data } = await api.get<FeedPerson[]>(`/feed/${checkInId}/likes`);
  return data;
}

/** Who reposted it, newest first. */
export async function getFeedReposters(checkInId: number): Promise<FeedPerson[]> {
  const { data } = await api.get<FeedPerson[]>(`/feed/${checkInId}/reposts`);
  return data;
}

/** One training as a card (opened from chat). */
export async function getFeedItem(checkInId: number): Promise<FeedItem> {
  const { data } = await api.get<FeedItem>(`/feed/${checkInId}`);
  return data;
}

/** People you follow: who you can send a training to. */
export async function getFollowingPeople(): Promise<FeedAuthor[]> {
  const { data } = await api.get<FeedAuthor[]>('/feed/people/following');
  return data;
}

/** "Send" in BJJ Flow chat: a training card to each person, then the note. */
export async function sendTrainingTo(checkInId: number, userIds: number[], message?: string): Promise<{ shareCount: number }> {
  const { data } = await api.post<{ shareCount: number }>(`/feed/${checkInId}/send`, { userIds, message: message || undefined });
  return data;
}

export async function getFeedComments(checkInId: number): Promise<FeedComment[]> {
  const { data } = await api.get<FeedComment[]>(`/feed/${checkInId}/comments`);
  return data;
}

export async function addFeedComment(checkInId: number, content: string): Promise<FeedComment | Queued> {
  return offlineWrite<FeedComment>({ method: 'post', url: `/feed/${checkInId}/comments`, data: { content }, label: 'offline.label.comment', invalidate: [['feedComments'], ['communityFeed']] });
}
