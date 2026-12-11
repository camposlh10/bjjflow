import Constants, { ExecutionEnvironment } from 'expo-constants';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { useEffect, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { useShareInbox } from '../store/shareInboxStore';
import { extractUrl } from '../utils/videoLinks';

// Expo Go and the web can't receive shares (it needs the app's own native build).
const DISABLED = Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** Wraps the app so "Compartilhar → BJJ Flow" from Instagram, YouTube, the gallery... reaches it. */
export function ShareIntentRoot({ children }: { children: ReactNode }) {
  return (
    <ShareIntentProvider options={{ disabled: DISABLED, resetOnBackground: true }}>
      <ShareListener />
      {children}
    </ShareIntentProvider>
  );
}

function ShareListener() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const receive = useShareInbox((s) => s.receive);

  useEffect(() => {
    if (!hasShareIntent) return;
    const video = shareIntent.files?.find((f) => f.mimeType?.startsWith('video/'));
    const url = shareIntent.webUrl ?? extractUrl(shareIntent.text);
    if (video) {
      receive({
        kind: 'file',
        uri: video.path,
        name: video.fileName || 'video.mp4',
        mimeType: video.mimeType,
        durationMs: video.duration,
      });
    } else if (url) {
      receive({ kind: 'link', url, title: shareIntent.meta?.title ?? null });
    } else {
      receive({ kind: 'unsupported' });
    }
    // The inbox holds it now; clear the native side so it isn't delivered twice.
    resetShareIntent();
  }, [hasShareIntent, shareIntent, receive, resetShareIntent]);

  return null;
}
