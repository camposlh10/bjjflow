import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';

import { apiErrorMessage } from '../../api/auth';
import { GymPreview, cancelJoinRequest, getGymPreview, requestToJoin } from '../../api/gyms';
import { resolveMediaUrl } from '../../api/posts';
import Icon from '../../components/Icon';
import { t } from '../../i18n';
import type { GymStackParamList } from '../../navigation/GymNavigator';
import { makeStyles, palette } from '../../theme/theme';
import { GymHeaderSkeleton, ScreenSkeleton } from '../../components/Skeleton';

type Nav = NativeStackNavigationProp<GymStackParamList, 'GymPreview'>;

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/**
 * A gym found in the app: what it is, and a button to ask to join it. The
 * gym's staff get the request and approve it; the invite code stays as the
 * instant way in.
 */
export default function GymPreviewScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<RouteProp<GymStackParamList, 'GymPreview'>>();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const preview = useQuery({ queryKey: ['gymPreview', params.gymId], queryFn: () => getGymPreview(params.gymId) });

  const setPreview = (g: GymPreview) => queryClient.setQueryData(['gymPreview', params.gymId], g);
  const ask = useMutation({
    mutationFn: () => requestToJoin(params.gymId, message.trim()),
    onSuccess: (g) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPreview(g);
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });
  const cancel = useMutation({
    mutationFn: () => cancelJoinRequest(params.gymId),
    onSuccess: setPreview,
    onError: (e) => setError(apiErrorMessage(e)),
  });

  const g = preview.data;
  if (!g) {
    return (
      <ScreenSkeleton padded={false}>
        <GymHeaderSkeleton />
      </ScreenSkeleton>
    );
  }
  const busy = ask.isPending || cancel.isPending;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.head}>
        {g.logoUrl ? (
          <Image source={{ uri: resolveMediaUrl(g.logoUrl) }} style={styles.logo} />
        ) : (
          <View style={[styles.logo, styles.logoFallback]}>
            <Text style={styles.logoText}>{initialsOf(g.name)}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{g.name}</Text>
          {g.city ? <Text style={styles.meta}>{g.city}</Text> : null}
        </View>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statValue}>{g.memberCount}</Text>
          <Text style={styles.statLabel}>{t('gym.preview.members')}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statValue}>{g.classCount}</Text>
          <Text style={styles.statLabel}>{t('gym.preview.classes')}</Text>
        </View>
      </View>

      {g.description ? <Text style={styles.description}>{g.description}</Text> : null}

      {g.photoUrls.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photos} contentContainerStyle={{ gap: 8 }}>
          {g.photoUrls.map((url) => (
            <Image key={url} source={{ uri: resolveMediaUrl(url) }} style={styles.photo} />
          ))}
        </ScrollView>
      )}

      {g.alreadyInAGym ? (
        <Text style={styles.note}>{t('gym.preview.alreadyInGym')}</Text>
      ) : g.myRequest === 'PENDING' ? (
        <View style={styles.pending}>
          <Icon name="clock-outline" size={20} color={palette.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.pendingTitle}>{t('gym.preview.pending')}</Text>
            <Text style={styles.pendingSub}>{t('gym.preview.pendingSub')}</Text>
          </View>
          <Pressable onPress={() => cancel.mutate()} disabled={busy} hitSlop={8} accessibilityRole="button">
            <Text style={styles.cancel}>{t('gym.preview.cancel')}</Text>
          </Pressable>
        </View>
      ) : (
        <>
          {g.myRequest === 'DECLINED' && <Text style={styles.note}>{t('gym.preview.declined')}</Text>}
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder={t('gym.preview.messagePlaceholder')}
            placeholderTextColor={palette.textSecondary}
            maxLength={200}
            multiline
            style={styles.input}
          />
          <Pressable
            style={({ pressed }) => [styles.ask, (pressed || busy) && { opacity: 0.85 }]}
            onPress={() => ask.mutate()}
            disabled={busy}
            accessibilityRole="button">
            {ask.isPending ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Icon name="account-plus" size={19} color="#FFFFFF" />
                <Text style={styles.askText}>{g.myRequest === 'DECLINED' ? t('gym.preview.askAgain') : t('gym.preview.ask')}</Text>
              </>
            )}
          </Pressable>
          <Text style={styles.hint}>{t('gym.preview.askHint')}</Text>
        </>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!g.alreadyInAGym && (
        <Pressable onPress={() => navigation.navigate('JoinGym')} style={styles.codeLink} hitSlop={8} accessibilityRole="link">
          <Icon name="key-variant" size={16} color={palette.primary} />
          <Text style={styles.codeText}>{t('gym.preview.haveCode')}</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = makeStyles(() => ({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 18, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background },
  head: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  logo: { width: 64, height: 64, borderRadius: 18 },
  logoFallback: { backgroundColor: palette.surfaceVariant, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: palette.textPrimary, fontSize: 20, fontWeight: '800' },
  name: { color: palette.textPrimary, fontSize: 22, fontWeight: '800' },
  meta: { color: palette.textSecondary, fontSize: 14, marginTop: 2 },
  stats: { flexDirection: 'row', backgroundColor: palette.surface, borderRadius: 16, paddingVertical: 14, marginTop: 18 },
  stat: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, backgroundColor: palette.surfaceVariant },
  statValue: { color: palette.textPrimary, fontSize: 22, fontWeight: '800' },
  statLabel: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
  description: { color: palette.textPrimary, fontSize: 14, lineHeight: 21, marginTop: 16 },
  photos: { marginTop: 16, marginHorizontal: -18, paddingHorizontal: 18 },
  photo: { width: 150, height: 110, borderRadius: 12, backgroundColor: palette.surfaceVariant },
  input: {
    marginTop: 22,
    minHeight: 64,
    borderRadius: 12,
    backgroundColor: palette.surface,
    color: palette.textPrimary,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  ask: {
    marginTop: 12,
    height: 52,
    borderRadius: 14,
    backgroundColor: palette.primary,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  hint: { color: palette.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 8 },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 22,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.primary,
  },
  pendingTitle: { color: palette.textPrimary, fontSize: 15, fontWeight: '700' },
  pendingSub: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
  cancel: { color: palette.primary, fontSize: 13, fontWeight: '700' },
  note: { color: palette.textSecondary, fontSize: 13, marginTop: 20 },
  error: { color: palette.primary, fontSize: 13, marginTop: 12 },
  codeLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'center', marginTop: 22 },
  codeText: { color: palette.primary, fontSize: 14, fontWeight: '700' },
}));
