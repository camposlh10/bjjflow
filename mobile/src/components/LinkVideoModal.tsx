import { createElement, useMemo } from 'react';
import { Linking, Modal, Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';

import { t, tf } from '../i18n';
import { makeStyles, palette } from '../theme/theme';
import { PROVIDER_LABEL, embedFor, providerOf } from '../utils/videoLinks';
import Icon from './Icon';

/** A saved YouTube / Instagram / Facebook / TikTok / Vimeo video, played with the site's own embed. */
export default function LinkVideoModal({ url, title, onClose }: { url: string; title?: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const provider = providerOf(url);
  const embed = useMemo(() => embedFor(url), [url]);

  // Fit the player in the screen, leaving room for the title and buttons.
  const maxH = height - insets.top - insets.bottom - 190;
  const aspect = embed?.aspect ?? 16 / 9;
  const w = Math.min(width, maxH * aspect);
  const h = w / aspect;

  const openOutside = () => Linking.openURL(url).catch(() => {});

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.screen, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.top}>
          <Text style={styles.source}>{PROVIDER_LABEL[provider]}</Text>
          <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={t('library.close')}>
            <Icon name="close" size={28} color="#FFFFFF" />
          </Pressable>
        </View>

        <View style={styles.center}>
          {embed ? (
            <View style={{ width: w, height: h, backgroundColor: '#000' }}>
              <Player src={embed.src} youtube={provider === 'youtube'} onLeave={(u) => Linking.openURL(u).catch(() => {})} />
            </View>
          ) : (
            <View style={styles.noEmbed}>
              <Icon name="video-outline" size={40} color={palette.textSecondary} />
              <Text style={styles.noEmbedText}>{t('library.player.noEmbed')}</Text>
            </View>
          )}
        </View>

        {!!title && (
          <Text style={styles.title} numberOfLines={2}>
            {title}
          </Text>
        )}
        <Pressable style={styles.outside} onPress={openOutside}>
          <Icon name="open-in-new" size={18} color="#FFFFFF" />
          <Text style={styles.outsideText}>{tf('library.player.openIn', { app: PROVIDER_LABEL[provider] })}</Text>
        </Pressable>
      </View>
    </Modal>
  );
}

function Player({ src, youtube, onLeave }: { src: string; youtube: boolean; onLeave: (url: string) => void }) {
  if (Platform.OS === 'web') {
    return createElement('iframe', {
      src,
      style: { width: '100%', height: '100%', border: 0 },
      allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture',
      allowFullScreen: true,
    });
  }
  // YouTube refuses to play in a WebView without a referring page, so it gets a small host page.
  const source = youtube
    ? {
        html: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${src}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe></body></html>`,
        baseUrl: 'https://bjjflow.app',
      }
    : { uri: src };
  const first = { current: true };
  const onRequest = (req: WebViewNavigation & { isTopFrame?: boolean }) => {
    if (first.current || req.isTopFrame === false || req.url === src || req.url.startsWith('about:')) {
      first.current = false;
      return true;
    }
    // "Ver no Instagram" and other links inside the player open in the real app.
    if (req.navigationType === 'click') {
      onLeave(req.url);
      return false;
    }
    return true;
  };
  return (
    <WebView
      source={source}
      style={{ flex: 1, backgroundColor: '#000' }}
      allowsInlineMediaPlayback
      allowsFullscreenVideo
      mediaPlaybackRequiresUserAction={false}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={onRequest}
    />
  );
}

const styles = makeStyles(() => ({
  screen: { flex: 1, backgroundColor: '#000' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, height: 44 },
  source: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  noEmbed: { alignItems: 'center', gap: 12, paddingHorizontal: 32 },
  noEmbedText: { color: '#D4D4D8', textAlign: 'center', fontSize: 15 },
  title: { color: '#FFFFFF', fontSize: 16, fontWeight: '600', paddingHorizontal: 20, marginBottom: 12 },
  outside: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: 20,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF22',
  },
  outsideText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600' },
}));
