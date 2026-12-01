import { createNavigationContainerRef } from '@react-navigation/native';

/**
 * The app's navigation container, for the few things drawn outside any
 * navigator (the tab bar's overlays) that still need to open a screen.
 */
export const navigationRef = createNavigationContainerRef();

/** Opens a match from anywhere, on the Início tab's stack. */
export function openMatch(matchId: number) {
  if (!navigationRef.isReady()) return;
  // Untyped on purpose: the ref spans every navigator in the app.
  (navigationRef.navigate as (name: string, params: object) => void)('Home', {
    screen: 'Match',
    params: { matchId },
    initial: false,
  });
}

type Navigate = (name: string, params?: object) => void;

/**
 * Opens the screen a notification points to: "match:12", "conversation:3",
 * "user:7", "matches", "progress", or anything else → the notification center.
 */
export function openLink(link: string | null) {
  if (!navigationRef.isReady()) return;
  const go = navigationRef.navigate as Navigate;
  const [kind, raw] = (link ?? '').split(':');
  const id = Number(raw);
  if (kind === 'match' && id) {
    openMatch(id);
  } else if (kind === 'conversation' && id) {
    go('Home', { screen: 'Conversation', params: { conversationId: id }, initial: false });
  } else if (kind === 'user' && id) {
    go('Home', { screen: 'UserProfile', params: { userId: id }, initial: false });
  } else if (kind === 'matches') {
    go('Home', { screen: 'Compete', params: { tab: 'matches' }, initial: false });
  } else if (kind === 'gym-requests') {
    go('Gym', { screen: 'JoinRequests', initial: false });
  } else if (kind === 'gym') {
    go('Gym', { screen: 'GymHome' });
  } else if (kind === 'progress') {
    go('Progress', { screen: 'ProgressMain' });
  } else {
    go('Home', { screen: 'NotificationCenter', initial: false });
  }
}
