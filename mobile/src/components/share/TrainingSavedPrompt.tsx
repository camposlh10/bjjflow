import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../../i18n';
import { useShareCard } from '../../store/shareCardStore';
import { makeStyles, palette } from '../../theme/theme';
import Icon from '../Icon';

/** How long the offer stays up before it slides away on its own. */
const SHOW_MS = 9000;

/**
 * Right after a training is saved: "Training logged" with a Share button that opens
 * the share pictures, the moment people most want to post. Sits just above the tab
 * bar (the rating burst, if any, shows at the top) and leaves on its own.
 */
export default function TrainingSavedPrompt() {
  const offer = useShareCard((s) => s.offer);
  const dismiss = useShareCard((s) => s.dismissOffer);
  const shareTraining = useShareCard((s) => s.shareTraining);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!offer) return;
    const timer = setTimeout(dismiss, SHOW_MS);
    return () => clearTimeout(timer);
  }, [offer, dismiss]);

  if (!offer) return null;

  return (
    <Animated.View
      key={offer.key}
      entering={FadeInDown.duration(260)}
      exiting={FadeOutDown.duration(200)}
      pointerEvents="box-none"
      // Above the tab bar (64 + the home indicator).
      style={[styles.wrap, { bottom: insets.bottom + 64 + 10 }]}>
      <View style={styles.card} accessibilityLiveRegion="polite">
        <View style={styles.check}>
          <Icon name={offer.queued ? 'cloud-upload-outline' : 'check'} size={18} color="#FFFFFF" />
        </View>
        <View style={styles.texts}>
          <Text style={styles.title} numberOfLines={offer.queued ? 2 : 1}>
            {offer.queued ? t('share.prompt.queued') : t('share.prompt.saved')}
          </Text>
          {!offer.queued && (
            <Text style={styles.sub} numberOfLines={1}>
              {t('share.prompt.hint')}
            </Text>
          )}
        </View>
        <Pressable
          onPress={() => shareTraining(offer.item)}
          style={({ pressed }) => [styles.share, pressed && { opacity: 0.85 }]}
          accessibilityRole="button">
          <Icon name="share-outline" size={16} color="#FFFFFF" />
          <Text style={styles.shareText}>{t('share.prompt.button')}</Text>
        </Pressable>
        <Pressable onPress={dismiss} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('a11y.close')}>
          <Icon name="close" size={20} color={palette.textSecondary} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = makeStyles(() => ({
  wrap: { position: 'absolute', left: 12, right: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingLeft: 12,
    paddingRight: 14,
    borderRadius: 18,
    backgroundColor: palette.surface,
    borderWidth: 1,
    borderColor: palette.surfaceVariant,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  check: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, gap: 1 },
  title: { color: palette.textPrimary, fontSize: 15, fontWeight: 'bold' },
  sub: { color: palette.textSecondary, fontSize: 12 },
  share: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: palette.primary,
  },
  shareText: { color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' },
}));
