import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  TextInput,
  View,
} from "react-native";
import { Text } from "react-native-paper";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { apiErrorMessage } from "../api/auth";
import type { FeedAuthor, FeedItem } from "../api/feed";
import { getFollowingPeople, sendTrainingTo } from "../api/feed";
import { getConversations } from "../api/messages";
import { searchUsers } from "../api/users";
import { t, tf } from "../i18n";
import { makeStyles, palette } from "../theme/theme";
import { PersonBadge } from "./BadgeIcons";
import { MiniAvatar } from "./FeedSocial";
import Icon from "./Icon";

type Person = Pick<
  FeedAuthor,
  "id" | "displayName" | "username" | "avatarUrl" | "pro"
>;

/**
 * "Send" on a training, Instagram-style: pick people (recent chats first, then who you
 * follow, or search anyone), add a note, and it lands in each BJJ Flow chat as a card.
 * The last row shares it outside the app (WhatsApp, Instagram...).
 */
export default function SendTrainingSheet({
  visible,
  item,
  onClose,
  onSent,
  onShareOutside,
}: {
  visible: boolean;
  item: FeedItem;
  onClose: () => void;
  onSent: (shareCount: number) => void;
  onShareOutside: () => void;
}) {
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Map<number, Person>>(new Map());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setQuery("");
    setPicked(new Map());
    setNote("");
    setError(null);
  }, [visible]);

  const chats = useQuery({
    queryKey: ["conversations"],
    queryFn: getConversations,
    enabled: visible,
  });
  const following = useQuery({
    queryKey: ["followingPeople"],
    queryFn: getFollowingPeople,
    enabled: visible,
  });
  const q = query.trim();
  const search = useQuery({
    queryKey: ["userSearch", q],
    queryFn: () => searchUsers(q),
    enabled: visible && q.length >= 2,
  });

  const people = useMemo<Person[]>(() => {
    const seen = new Set<number>([item.author.id]);
    const out: Person[] = [];
    const add = (p: Person) => {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        out.push(p);
      }
    };
    if (q.length >= 2) {
      (search.data ?? []).forEach(add);
      return out;
    }
    (chats.data ?? []).forEach((c) => add(c.other));
    (following.data ?? []).forEach(add);
    return out;
  }, [chats.data, following.data, search.data, q, item.author.id]);

  const toggle = (p: Person) => {
    Haptics.selectionAsync();
    setPicked((prev) => {
      const next = new Map(prev);
      if (next.has(p.id)) next.delete(p.id);
      else if (next.size < 20) next.set(p.id, p);
      return next;
    });
  };

  const send = useMutation({
    mutationFn: () =>
      sendTrainingTo(item.checkInId, [...picked.keys()], note.trim()),
    onSuccess: (res) => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onSent(res.shareCount);
      queryClient.invalidateQueries({ queryKey: ["conversations"] });
      onClose();
    },
    onError: (e) => setError(apiErrorMessage(e)),
  });

  const loading =
    q.length >= 2 ? search.isLoading : chats.isLoading || following.isLoading;
  const count = picked.size;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel={t("a11y.close")}
        />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <View style={styles.handle} />
          <Text style={styles.title}>{t("feed.send.title")}</Text>

          <View style={styles.search}>
            <Icon name="magnify" size={18} color={palette.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("feed.send.search")}
              placeholderTextColor={palette.textSecondary}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
            />
          </View>

          {loading ? (
            <ActivityIndicator
              color={palette.primary}
              style={{ marginVertical: 24 }}
            />
          ) : (
            <FlatList
              data={people}
              keyExtractor={(p) => String(p.id)}
              style={styles.list}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <Text style={styles.empty}>
                  {q.length >= 2
                    ? t("feed.send.noResults")
                    : t("feed.send.empty")}
                </Text>
              }
              renderItem={({ item: p }) => {
                const on = picked.has(p.id);
                return (
                  <Pressable
                    style={styles.row}
                    onPress={() => toggle(p)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                  >
                    <MiniAvatar person={p} size={44} />
                    <View style={{ flex: 1 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.name} numberOfLines={1}>
                          {p.displayName}
                        </Text>
                        <PersonBadge pro={p.pro} />
                      </View>
                      {p.username ? (
                        <Text style={styles.meta}>@{p.username}</Text>
                      ) : null}
                    </View>
                    <View style={[styles.check, on && styles.checkOn]}>
                      {on && <Icon name="check" size={15} color="#FFFFFF" />}
                    </View>
                  </Pressable>
                );
              }}
            />
          )}

          {count > 0 ? (
            <View style={styles.compose}>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t("feed.send.note")}
                placeholderTextColor={palette.textSecondary}
                style={styles.noteInput}
                maxLength={2000}
                multiline
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Pressable
                onPress={() => send.mutate()}
                disabled={send.isPending}
                style={({ pressed }) => [
                  styles.sendBtn,
                  pressed && { opacity: 0.85 },
                ]}
                accessibilityRole="button"
              >
                {send.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.sendText}>
                    {count === 1
                      ? t("feed.send.button")
                      : tf("feed.send.buttonMany", { n: count })}
                  </Text>
                )}
              </Pressable>
            </View>
          ) : (
            <Pressable
              style={styles.outside}
              onPress={onShareOutside}
              accessibilityRole="button"
            >
              <View style={styles.outsideIcon}>
                <Icon
                  name="share-outline"
                  size={20}
                  color={palette.textPrimary}
                />
              </View>
              <Text style={styles.outsideText}>{t("feed.send.outside")}</Text>
              <Icon
                name="chevron-right"
                size={18}
                color={palette.textSecondary}
              />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = makeStyles(() => ({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.55)" },
  sheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    height: "78%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: palette.outline,
    marginVertical: 10,
  },
  title: {
    color: palette.textPrimary,
    fontSize: 16,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 12,
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: palette.surfaceVariant,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    marginBottom: 8,
  },
  searchInput: { flex: 1, color: palette.textPrimary, fontSize: 15 },
  list: { flex: 1 },
  empty: {
    color: palette.textSecondary,
    textAlign: "center",
    marginVertical: 24,
    paddingHorizontal: 20,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: {
    color: palette.textPrimary,
    fontSize: 15,
    fontWeight: "700",
    flexShrink: 1,
  },
  meta: { color: palette.textSecondary, fontSize: 13, marginTop: 1 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: palette.outline,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: palette.primary, borderColor: palette.primary },
  compose: {
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: palette.surfaceVariant,
  },
  noteInput: {
    color: palette.textPrimary,
    fontSize: 15,
    backgroundColor: palette.surfaceVariant,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    maxHeight: 90,
  },
  error: { color: palette.primary, fontSize: 13 },
  sendBtn: {
    height: 46,
    borderRadius: 12,
    backgroundColor: palette.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  outside: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: palette.surfaceVariant,
  },
  outsideIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: palette.surfaceVariant,
    alignItems: "center",
    justifyContent: "center",
  },
  outsideText: {
    flex: 1,
    color: palette.textPrimary,
    fontSize: 15,
    fontWeight: "600",
  },
}));
