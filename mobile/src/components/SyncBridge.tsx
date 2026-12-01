import { Query, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { onConnectivityChange } from '../offline/network';
import { flushOutbox, useOutbox } from '../offline/outbox';
import { applyPersonUpdate } from '../realtime/people';
import { onRealtimeEvent, startRealtime, stopRealtime } from '../realtime/realtime';

const FLUSH_INTERVAL_MS = 20_000;

/**
 * Keeps the signed-in app in sync while it is in the foreground: holds the
 * realtime connection open, turns its events into cache refreshes, and sends
 * anything waiting in the offline outbox. Renders nothing.
 */
export default function SyncBridge() {
  const queryClient = useQueryClient();

  // Live connection: open while the app is in the foreground.
  useEffect(() => {
    if (AppState.currentState !== 'background') startRealtime();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        startRealtime();
        void flushOutbox();
      } else if (state === 'background') {
        stopRealtime();
      }
    });
    return () => {
      subscription.remove();
      stopRealtime();
    };
  }, []);

  // Server hints -> refresh just what changed.
  useEffect(
    () =>
      onRealtimeEvent((event) => {
        if (event.type === 'ready') {
          // (Re)connected: catch up on what may have been missed while the link
          // was down. Only lists last loaded before that moment, and never one
          // that is loading right now (restarting it would only delay it).
          const missed = (query: Query) => query.state.dataUpdatedAt < event.since && query.state.fetchStatus === 'idle';
          // Messages and alerts, plus pictures that changed meanwhile in the lists that show people.
          for (const key of [
            'conversations',
            'notifications',
            'messages',
            'matches',
            'communityFeed',
            'gymFeed',
            'gymMembers',
            'ranking',
            'matchPosts',
            'userProfile',
          ]) {
            queryClient.invalidateQueries({ queryKey: [key], predicate: missed });
          }
          void flushOutbox();
        } else if (event.type === 'person') {
          // A new picture or name: swap it into everything on screen, no refetch needed.
          applyPersonUpdate(queryClient, event);
        } else if (event.type === 'gym') {
          queryClient.invalidateQueries({ queryKey: ['myGym'] });
        } else if (event.type === 'message') {
          // An open thread asks only for messages after its last one.
          queryClient.invalidateQueries({ queryKey: ['messages', event.conversationId] });
          queryClient.invalidateQueries({ queryKey: ['conversations'] });
        } else if (event.type === 'notification') {
          queryClient.invalidateQueries({ queryKey: ['notifications'] });
          if (event.link?.startsWith('gym')) {
            // A post, an approval to join, or a new request to approve.
            queryClient.invalidateQueries({ queryKey: ['gymFeed'] });
            queryClient.invalidateQueries({ queryKey: ['myGym'] });
            queryClient.invalidateQueries({ queryKey: ['joinRequests'] });
          }
          // A challenge, a round or a result: the invite popup and match screens refresh.
          if (event.link?.startsWith('match:')) {
            for (const key of ['matches', 'match', 'versus', 'myRating', 'ranking']) {
              queryClient.invalidateQueries({ queryKey: [key] });
            }
          }
        }
      }),
    [queryClient],
  );

  // Outbox: send on start (it waits for the saved queue to load) and keep retrying while non-empty.
  const pending = useOutbox((state) => state.items.length);
  useEffect(() => {
    void flushOutbox();
    // Back online: send what was saved while offline, right away.
    return onConnectivityChange((online) => {
      if (online) void flushOutbox();
    });
  }, []);
  useEffect(() => {
    if (pending === 0) return;
    const timer = setInterval(() => void flushOutbox(), FLUSH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [pending]);

  return null;
}
