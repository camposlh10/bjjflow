import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Alert, FlatList, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';

import { apiErrorMessage } from '../../api/auth';
import { JoinRequest, decideJoinRequest, getJoinRequests } from '../../api/gyms';
import BeltVisual from '../../components/BeltVisual';
import { Avatar } from '../../components/CommunityFeed';
import Icon from '../../components/Icon';
import { rankBarColorFor } from '../../constants/belts';
import { t } from '../../i18n';
import { makeStyles, palette } from '../../theme/theme';
import { postedAgo } from '../../utils/time';
import { RowSkeleton, ScreenSkeleton, SkeletonList } from '../../components/Skeleton';

/** People asking to join the gym, for the owner and instructors to approve or decline. */
export default function JoinRequestsScreen() {
  const queryClient = useQueryClient();
  const requests = useQuery({ queryKey: ['joinRequests'], queryFn: getJoinRequests });
  const decide = useMutation({
    mutationFn: (v: { id: number; approve: boolean }) => decideJoinRequest(v.id, v.approve),
    onMutate: (v) =>
      queryClient.setQueryData<JoinRequest[]>(['joinRequests'], (old) => (old ?? []).filter((r) => r.id !== v.id)),
    onSuccess: (_, v) => {
      if (v.approve) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      queryClient.invalidateQueries({ queryKey: ['gymMembers'] });
      queryClient.invalidateQueries({ queryKey: ['myGym'] });
    },
    onError: (e) => {
      Alert.alert(apiErrorMessage(e));
      queryClient.invalidateQueries({ queryKey: ['joinRequests'] });
    },
  });

  if (requests.isLoading) {
    return (
      <ScreenSkeleton>
        <SkeletonList count={5}>{() => <RowSkeleton trailing />}</SkeletonList>
      </ScreenSkeleton>
    );
  }

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={requests.data ?? []}
      keyExtractor={(r) => String(r.id)}
      onRefresh={() => requests.refetch()}
      refreshing={requests.isRefetching}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Icon name="account-check" size={40} color={palette.surfaceVariant} />
          <Text style={styles.emptyText}>{t('gym.requests.empty')}</Text>
        </View>
      }
      renderItem={({ item }) => (
        <View style={styles.card}>
          <View style={styles.row}>
            <Avatar name={item.user.displayName} url={item.user.avatarUrl} size={46} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name} numberOfLines={1}>
                {item.user.displayName}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {[item.city, item.createdAt ? postedAgo(item.createdAt) : null].filter(Boolean).join(' · ')}
              </Text>
              {item.user.belt && (
                <View style={styles.belt}>
                  <BeltVisual
                    color={item.user.belt.colorHex}
                    rankBarColor={rankBarColorFor(item.user.belt.slug)}
                    stripes={item.user.belt.stripes}
                    height={9}
                  />
                </View>
              )}
            </View>
          </View>
          {item.message ? <Text style={styles.message}>“{item.message}”</Text> : null}
          <View style={styles.buttons}>
            <Pressable
              style={({ pressed }) => [styles.decline, pressed && { opacity: 0.8 }]}
              onPress={() => decide.mutate({ id: item.id, approve: false })}
              accessibilityRole="button">
              <Text style={styles.declineText}>{t('gym.requests.decline')}</Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.approve, pressed && { opacity: 0.85 }]}
              onPress={() => decide.mutate({ id: item.id, approve: true })}
              accessibilityRole="button">
              <Icon name="check" size={18} color="#FFFFFF" />
              <Text style={styles.approveText}>{t('gym.requests.approve')}</Text>
            </Pressable>
          </View>
        </View>
      )}
    />
  );
}

const styles = makeStyles(() => ({
  screen: { flex: 1, backgroundColor: palette.background },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.background },
  empty: { alignItems: 'center', gap: 10, paddingTop: 60 },
  emptyText: { color: palette.textSecondary, fontSize: 14, textAlign: 'center' },
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  name: { color: palette.textPrimary, fontSize: 16, fontWeight: '700' },
  meta: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
  belt: { width: 52, marginTop: 6 },
  message: { color: palette.textPrimary, fontSize: 14, marginTop: 10, fontStyle: 'italic' },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  decline: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  declineText: { color: palette.textPrimary, fontSize: 14, fontWeight: '700' },
  approve: {
    flex: 1.4,
    height: 42,
    borderRadius: 12,
    backgroundColor: palette.primary,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
}));
