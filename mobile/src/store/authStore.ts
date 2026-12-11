import * as SecureStore from './secureStorage';
import { create } from 'zustand';

import { clearPersistedCache } from '../queryClient';

export type Belt = {
  slug: string;
  name: string;
  namePt: string;
  colorHex: string;
  stripes: number;
};

export type User = {
  id: number;
  email: string;
  username?: string;
  displayName: string;
  age: number | null;
  weightKg: number | null;
  heightCm: number | null;
  belt: Belt | null;
  admin?: boolean;
  pro?: boolean;
  /** False until the person enters the code we emailed; missing on sessions saved by older builds. */
  emailVerified?: boolean;
};

export type OnboardingAnswers = {
  firstName?: string;
  lastName?: string;
  username?: string;
  age?: number;
  gender?: string;
  city?: string;
  country?: string;
  state?: string;
  favoriteArt?: string;
  trainingStartYear?: number;
  beltSlug?: string;
  stripes?: number;
  weightKg?: number;
  heightCm?: number;
};

type Tokens = { accessToken: string; refreshToken: string };

type AuthState = {
  hydrated: boolean;
  accessToken: string | null;
  refreshToken: string | null;
  user: User | null;
  onboarding: OnboardingAnswers;
  setOnboarding: (answers: Partial<OnboardingAnswers>) => void;
  setAuth: (tokens: Tokens, user: User) => Promise<void>;
  setTokens: (tokens: Tokens) => Promise<void>;
  setUser: (user: User) => void;
  /** revoke=false skips the server call (used when the server already ended the session). */
  logout: (options?: { revoke?: boolean }) => Promise<void>;
  hydrate: () => Promise<void>;
};

const ACCESS_KEY = 'bjjflow.accessToken';
const REFRESH_KEY = 'bjjflow.refreshToken';
const USER_KEY = 'bjjflow.user';

export const useAuthStore = create<AuthState>((set, get) => ({
  hydrated: false,
  accessToken: null,
  refreshToken: null,
  user: null,
  onboarding: {},

  setOnboarding: (answers) =>
    set((state) => ({ onboarding: { ...state.onboarding, ...answers } })),

  setAuth: async (tokens, user) => {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken),
      SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken),
      SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)),
    ]);
    set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user, onboarding: {} });
  },

  setTokens: async (tokens) => {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken),
      SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken),
    ]);
    set({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
  },

  setUser: (user) => {
    SecureStore.setItemAsync(USER_KEY, JSON.stringify(user)).catch(() => undefined);
    set({ user });
  },

  logout: async (options) => {
    // Stop pushing to this phone for this account (needs the session, so first).
    await import('../notifications/push').then(({ unregisterPush }) => unregisterPush()).catch(() => undefined);
    const refreshToken = get().refreshToken;
    if (refreshToken && options?.revoke !== false) {
      // End the session server-side too, so the token is useless if it ever leaked.
      // Not awaited: signing out must work offline. Lazy import avoids a cycle
      // (the API client itself imports this store).
      void import('../api/client').then(({ revokeSession }) => revokeSession(refreshToken));
    }
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_KEY),
      SecureStore.deleteItemAsync(REFRESH_KEY),
      SecureStore.deleteItemAsync(USER_KEY),
    ]);
    // Drop the previous user's persisted query cache so the next login starts clean.
    await clearPersistedCache();
    // Never send this user's unsent messages/check-ins under the next user's session.
    await import('../offline/outbox').then(({ useOutbox }) => useOutbox.getState().clear());
    // A session being recorded belongs to this user too (also removes its notification).
    await import('./recordingStore').then(({ useRecording }) => useRecording.getState().clear()).catch(() => undefined);
    set({ accessToken: null, refreshToken: null, user: null });
  },

  hydrate: async () => {
    try {
      const [accessToken, refreshToken, userJson] = await Promise.all([
        SecureStore.getItemAsync(ACCESS_KEY),
        SecureStore.getItemAsync(REFRESH_KEY),
        SecureStore.getItemAsync(USER_KEY),
      ]);
      set({
        accessToken,
        refreshToken,
        user: userJson ? (JSON.parse(userJson) as User) : null,
        hydrated: true,
      });
      // An expired token gets refreshed now, while the saved screens load,
      // instead of after the first requests fail. Lazy import: the API client
      // imports this store.
      if (accessToken && refreshToken) {
        void import('../api/client').then(({ ensureFreshToken }) => ensureFreshToken());
      }
    } catch {
      set({ hydrated: true });
    }
  },
}));
