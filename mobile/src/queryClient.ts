import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';

// Bump when a cached response SHAPE changes incompatibly — invalidates old caches.
export const CACHE_BUSTER = 'v3';
// A week: screens opened in that time keep working offline.
export const CACHE_MAX_AGE = 1000 * 60 * 60 * 24 * 7;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Cached data is "fresh" for 30s (instant re-entry); kept 24h so it survives
      // app restarts (the persister restores it instantly, then revalidates).
      staleTime: 30_000,
      gcTime: CACHE_MAX_AGE,
      // One quick retry absorbs transient blips, then fail fast (no 30s spins).
      retry: 1,
      retryDelay: (attempt) => Math.min(800 * 2 ** attempt, 3000),
      refetchOnReconnect: 'always',
      refetchOnWindowFocus: false,
    },
    mutations: {
      // Mutations must run while offline: offlineWrite queues them itself, and
      // onlineWrite reports "needs a connection" at once instead of pausing.
      networkMode: 'always',
    },
  },
});

const storagePersister = createAsyncStoragePersister({
  storage: AsyncStorage,
  key: 'bjjflow.rq-cache',
  throttleTime: 1000,
});

// The saved cache is read back before any screen can show data, and rewritten
// whenever data changes, so it is kept small: the screens used most recently,
// the first page of each feed, and nothing that only duplicates other entries.
const MAX_SAVED_QUERIES = 40;
/** `home` only seeds stats, gym, notifications and profile, which are saved on their own. */
const NOT_SAVED = new Set(['home', 'userSearch']);

type Paged = { pages: unknown[]; pageParams: unknown[] };
const isPaged = (data: unknown): data is Paged =>
  !!data && typeof data === 'object' && Array.isArray((data as Paged).pages) && Array.isArray((data as Paged).pageParams);

function slim(client: PersistedClient): PersistedClient {
  const queries = client.clientState.queries
    .filter((query) => !NOT_SAVED.has(String(query.queryKey[0])))
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .slice(0, MAX_SAVED_QUERIES)
    .map((query) => {
      const data = query.state.data;
      if (!isPaged(data) || data.pages.length <= 1) return query;
      return { ...query, state: { ...query.state, data: { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) } } };
    });
  return { ...client, clientState: { ...client.clientState, queries } };
}

/** Writes a slimmed copy of the cache to AsyncStorage so it can be restored on next launch. */
export const asyncStoragePersister: Persister = {
  persistClient: (client) => storagePersister.persistClient(slim(client)),
  restoreClient: () => storagePersister.restoreClient(),
  removeClient: () => storagePersister.removeClient(),
};

/** Wipe in-memory + persisted cache — call on logout so the next user starts clean. */
export async function clearPersistedCache() {
  queryClient.clear();
  try {
    await asyncStoragePersister.removeClient();
  } catch {
    // ignore — storage may be unavailable
  }
}
