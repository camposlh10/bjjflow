import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { ReactNode, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  View,
} from "react-native";
import { Text } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { FeedAuthor, FeedItem, FeedPerson } from "../api/feed";
import { getFeedLikers, getFeedReposters } from "../api/feed";
import { resolveMediaUrl } from "../api/posts";
import { followUser, unfollowUser } from "../api/users";
import { t, tf } from "../i18n";
import { makeStyles, palette } from "../theme/theme";
import { PersonBadge } from "./BadgeIcons";
import Icon, { type IconName } from "./Icon";
import SendTrainingSheet from "./SendTrainingSheet";
import { useFeedItemActions } from "./TrainingCard";

/**
 * The Instagram-style social parts of a training card: "X repostou" above it, a follow
 * button in its header, and under it the action row (like, comment, repost, send, each
 * with its number) plus "Curtido por ...". Tapping a number lists the people behind it.
 */

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")
  ).toUpperCase();
}

export function MiniAvatar({
  person,
  size = 20,
  ring,
}: {
  person: Pick<FeedAuthor, "displayName" | "avatarUrl">;
  size?: number;
  ring?: boolean;
}) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  const ringStyle = ring
    ? { borderWidth: 2, borderColor: palette.surface }
    : null;
  return person.avatarUrl ? (
    <Image
      source={{ uri: resolveMediaUrl(person.avatarUrl) }}
      style={[box, ringStyle]}
    />
  ) : (
    <View style={[box, ringStyle, styles.avatarFallback]}>
      <Text style={[styles.avatarText, { fontSize: Math.max(8, size * 0.36) }]}>
        {initialsOf(person.displayName)}
      </Text>
    </View>
  );
}

/** "🔁 Ana repostou" above a card that's on Seguindo because of a repost. */
export function RepostLine({ item }: { item: FeedItem }) {
  if (!item.repostedBy) return null;
  return (
    <View style={styles.repostLine}>
      <Icon name="repeat" size={14} color={palette.textSecondary} />
      <Text style={styles.repostText} numberOfLines={1}>
        {tf("feed.repostedBy", { name: item.repostedBy.displayName })}
      </Text>
    </View>
  );
}

/**
 * "Seguir" in the card header for an author you don't follow. After a tap it stays as
 * "Seguindo" (tap again to undo) until the feed reloads; otherwise `fallback` shows.
 */
export function FollowButton({
  item,
  fallback = null,
}: {
  item: FeedItem;
  fallback?: ReactNode;
}) {
  const { follow, mine } = useFeedItemActions(item);
  const [touched, setTouched] = useState(false);
  // Older servers don't say; no button then.
  if (
    mine ||
    item.followingAuthor === undefined ||
    (item.followingAuthor && !touched)
  )
    return <>{fallback}</>;
  const on = !!item.followingAuthor;
  return (
    <Pressable
      onPress={() => {
        setTouched(true);
        Haptics.selectionAsync();
        follow.mutate(!on);
      }}
      hitSlop={6}
      style={({ pressed }) => [
        styles.follow,
        on && styles.followOn,
        pressed && { opacity: 0.8 },
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
    >
      <Text style={[styles.followText, on && styles.followTextOn]}>
        {on ? t("feed.following") : t("feed.follow")}
      </Text>
    </Pressable>
  );
}

/** Icon that acts, and a number next to it that lists who (Instagram: tap the count). */
function Action({
  icon,
  color = palette.textPrimary,
  count,
  onPress,
  onPressCount,
  label,
  disabled,
}: {
  icon: IconName;
  color?: string;
  count?: number;
  onPress: () => void;
  onPressCount?: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <View style={styles.action}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => [
          pressed && { transform: [{ scale: 0.86 }] },
          disabled && { opacity: 0.35 },
        ]}
      >
        <Icon name={icon} size={23} color={color} />
      </Pressable>
      {count !== undefined && count > 0 && (
        <Pressable
          onPress={onPressCount ?? onPress}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.count}>{count.toLocaleString()}</Text>
        </Pressable>
      )}
    </View>
  );
}

export function FeedSocialBar({
  item,
  onComment,
  onPressPerson,
}: {
  item: FeedItem;
  onComment: () => void;
  onPressPerson?: (userId: number) => void;
}) {
  const { like, repost, onShare, addSends, mine } = useFeedItemActions(item);
  const [list, setList] = useState<"likes" | "reposts" | null>(null);
  const [sending, setSending] = useState(false);
  const liked = item.likedByMe;
  const reposted = !!item.repostedByMe;

  return (
    <View>
      <View style={styles.actions}>
        <Action
          icon={liked ? "heart" : "heart-outline"}
          color={liked ? palette.primary : palette.textPrimary}
          count={item.likeCount}
          onPress={() => {
            Haptics.selectionAsync();
            like.mutate();
          }}
          onPressCount={() => setList("likes")}
          label={t("a11y.like")}
        />
        <Action
          icon="comment-outline"
          count={item.commentCount}
          onPress={onComment}
          label={t("a11y.comment")}
        />
        <Action
          icon="repeat"
          color={reposted ? "#22C55E" : palette.textPrimary}
          count={item.repostCount ?? 0}
          onPress={() => {
            Haptics.selectionAsync();
            repost.mutate();
          }}
          onPressCount={() => setList("reposts")}
          // Your own trainings can't be reposted; the count still lists who did.
          disabled={mine}
          label={reposted ? t("feed.unrepost") : t("feed.repost")}
        />
        <Action
          icon="send"
          count={item.shareCount}
          onPress={() => setSending(true)}
          label={t("feed.send")}
        />
      </View>

      <LikedByLine item={item} onPress={() => setList("likes")} />

      <FeedPeopleSheet
        checkInId={item.checkInId}
        kind={list}
        onClose={() => setList(null)}
        onPressPerson={(id) => {
          setList(null);
          onPressPerson?.(id);
        }}
      />
      <SendTrainingSheet
        visible={sending}
        item={item}
        onClose={() => setSending(false)}
        onSent={addSends}
        onShareOutside={() => {
          setSending(false);
          void onShare();
        }}
      />
    </View>
  );
}

/** "Curtido por Ana e outras 12 pessoas", with their faces. */
function LikedByLine({
  item,
  onPress,
}: {
  item: FeedItem;
  onPress: () => void;
}) {
  if (item.likeCount <= 0) return null;
  const people = item.likedBy ?? [];
  let text: ReactNode;
  if (people.length === 0) {
    text =
      item.likedByMe && item.likeCount === 1 ? (
        t("feed.likedBy.you")
      ) : (
        <Text style={styles.bold}>
          {tf(item.likeCount === 1 ? "feed.likes.one" : "feed.likes.many", {
            n: item.likeCount,
          })}
        </Text>
      );
  } else {
    const others = item.likeCount - 1;
    text = (
      <>
        {t("feed.likedBy.prefix")}{" "}
        <Text style={styles.bold}>{people[0].displayName.split(" ")[0]}</Text>
        {others > 0 && (
          <>
            {` ${t("feed.likedBy.and")} `}
            <Text style={styles.bold}>
              {tf(
                others === 1 ? "feed.likedBy.oneOther" : "feed.likedBy.others",
                { n: others.toLocaleString() },
              )}
            </Text>
          </>
        )}
      </>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      style={styles.likedBy}
      accessibilityRole="button"
    >
      {people.length > 0 && (
        <View style={styles.faces}>
          {people.slice(0, 2).map((p, i) => (
            <View key={p.id} style={i > 0 ? { marginLeft: -7 } : null}>
              <MiniAvatar person={p} size={20} ring />
            </View>
          ))}
        </View>
      )}
      <Text style={styles.likedByText} numberOfLines={1}>
        {text}
      </Text>
    </Pressable>
  );
}

/** "Curtidas" / "Reposts": who, with a follow button on each. */
export function FeedPeopleSheet({
  checkInId,
  kind,
  onClose,
  onPressPerson,
}: {
  checkInId: number;
  kind: "likes" | "reposts" | null;
  onClose: () => void;
  onPressPerson: (userId: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const key = ["feedPeople", kind, checkInId];
  const people = useQuery({
    queryKey: key,
    queryFn: () =>
      kind === "reposts"
        ? getFeedReposters(checkInId)
        : getFeedLikers(checkInId),
    enabled: !!kind,
  });
  const toggleFollow = async (row: FeedPerson) => {
    Haptics.selectionAsync();
    const on = !row.followedByMe;
    queryClient.setQueryData<FeedPerson[]>(key, (old) =>
      old?.map((r) =>
        r.person.id === row.person.id ? { ...r, followedByMe: on } : r,
      ),
    );
    try {
      await (on ? followUser(row.person.id) : unfollowUser(row.person.id));
      queryClient.invalidateQueries({ queryKey: ["communityFeed"] });
    } catch {
      queryClient.setQueryData<FeedPerson[]>(key, (old) =>
        old?.map((r) =>
          r.person.id === row.person.id ? { ...r, followedByMe: !on } : r,
        ),
      );
    }
  };

  return (
    <Modal
      visible={!!kind}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.backdrop}
        onPress={onClose}
        accessibilityLabel={t("a11y.close")}
      />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.handle} />
        <Text style={styles.sheetTitle}>
          {kind === "reposts"
            ? t("feed.people.reposts")
            : t("feed.people.likes")}
        </Text>
        {people.isLoading ? (
          <ActivityIndicator
            color={palette.primary}
            style={{ marginVertical: 30 }}
          />
        ) : (
          <FlatList
            data={people.data ?? []}
            keyExtractor={(r) => String(r.person.id)}
            ListEmptyComponent={
              <Text style={styles.empty}>{t("feed.people.empty")}</Text>
            }
            renderItem={({ item: row }) => (
              <View style={styles.personRow}>
                <Pressable
                  style={styles.personMain}
                  onPress={() => onPressPerson(row.person.id)}
                  accessibilityRole="button"
                >
                  <MiniAvatar person={row.person} size={44} />
                  <View style={{ flex: 1 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.personName} numberOfLines={1}>
                        {row.person.displayName}
                      </Text>
                      <PersonBadge pro={row.person.pro} />
                    </View>
                    {row.person.username ? (
                      <Text style={styles.personMeta}>
                        @{row.person.username}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
                {!row.me && (
                  <Pressable
                    onPress={() => toggleFollow(row)}
                    style={({ pressed }) => [
                      styles.follow,
                      row.followedByMe && styles.followOn,
                      pressed && { opacity: 0.8 },
                    ]}
                    accessibilityRole="button"
                  >
                    <Text
                      style={[
                        styles.followText,
                        row.followedByMe && styles.followTextOn,
                      ]}
                    >
                      {row.followedByMe
                        ? t("feed.following")
                        : t("feed.follow")}
                    </Text>
                  </Pressable>
                )}
              </View>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = makeStyles(() => ({
  avatarFallback: {
    backgroundColor: palette.surfaceVariant,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: palette.textPrimary, fontWeight: "bold" },

  repostLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: -2,
  },
  repostText: {
    color: palette.textSecondary,
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },

  follow: {
    paddingHorizontal: 14,
    height: 32,
    borderRadius: 10,
    backgroundColor: palette.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  followOn: { backgroundColor: palette.surfaceVariant },
  followText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  followTextOn: { color: palette.textPrimary },

  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    paddingTop: 4,
  },
  action: { flexDirection: "row", alignItems: "center", gap: 6 },
  count: { color: palette.textPrimary, fontSize: 14, fontWeight: "700" },

  likedBy: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  faces: { flexDirection: "row" },
  likedByText: { color: palette.textPrimary, fontSize: 13, flexShrink: 1 },
  bold: { fontWeight: "800", color: palette.textPrimary },

  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    maxHeight: "75%",
    minHeight: 260,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.outline,
    marginVertical: 10,
  },
  sheetTitle: {
    color: palette.textPrimary,
    fontSize: 16,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 10,
  },
  empty: {
    color: palette.textSecondary,
    textAlign: "center",
    marginVertical: 30,
  },
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
  },
  personMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  personName: {
    color: palette.textPrimary,
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  personMeta: { color: palette.textSecondary, fontSize: 13, marginTop: 1 },
}));
