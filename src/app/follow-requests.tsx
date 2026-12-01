import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, View } from "react-native";
import { Text } from "../components/ui/Text";
import Animated, { FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";
import { db } from "../../firebaseConfig";
import Avatar from "../components/ui/Avatar";
import Button from "../components/ui/Button";
import { useTheme } from "../context/ThemeContext";
import { haptics } from "../lib/haptics";
import { approveRequest, declineRequest, loadIncomingRequests } from "../lib/privacy";

type Row = {
  id: string;
  displayName: string;
  username: string | null;
  photoURL: string | null;
};

// People waiting to follow your private account. Approve lets them see
// your collection, posts and stories; Decline quietly removes the request.
export default function FollowRequestsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const requests = await loadIncomingRequests();
        const people = await Promise.all(
          requests.map(async (r) => {
            const snap = await getDoc(doc(db, "users", r.requesterId)).catch(() => null);
            const data = snap?.exists() ? snap.data() : {};
            return {
              id: r.requesterId,
              displayName: data.displayName || "Unnamed Collector",
              username: typeof data.username === "string" ? data.username : null,
              photoURL: data.photoURL || null,
            };
          }),
        );
        if (!cancelled) setRows(people);
      } catch (error) {
        console.error("Error loading follow requests:", error);
        if (!cancelled) setRows([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handle = async (row: Row, action: "approve" | "decline") => {
    if (busy) return;
    setBusy(row.id);
    try {
      if (action === "approve") {
        await approveRequest(row.id);
        haptics.success();
      } else {
        await declineRequest(row.id);
        haptics.select();
      }
      setRows((r) => r?.filter((x) => x.id !== row.id) ?? null);
    } catch (error: any) {
      Alert.alert(
        action === "approve" ? "Couldn't approve" : "Couldn't decline",
        error?.message ?? "Please try again.",
      );
    } finally {
      setBusy(null);
    }
  };

  if (rows === null) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={rows.length ? styles.list : styles.centered}
      data={rows}
      keyExtractor={(r) => r.id}
      ListEmptyComponent={
        <View style={styles.empty}>
          <Ionicons name="people-outline" size={32} color={colors.tertiaryText} />
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No requests right now</Text>
          <Text style={[styles.emptyText, { color: colors.secondaryText }]}>
            When your account is private, people who want to follow you show up here.
          </Text>
        </View>
      }
      renderItem={({ item, index }) => (
        <Animated.View
          entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(260)}
          exiting={FadeOut.duration(180)}
          layout={LinearTransition}
          style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Pressable
            style={styles.person}
            onPress={() => router.push(`/user/${item.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`Open ${item.displayName}'s profile`}
          >
            <Avatar name={item.displayName} photoURL={item.photoURL} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
                {item.displayName}
              </Text>
              {item.username ? (
                <Text style={[styles.handle, { color: colors.secondaryText }]} numberOfLines={1}>
                  @{item.username}
                </Text>
              ) : null}
            </View>
          </Pressable>
          <View style={styles.actions}>
            <Button
              title="Approve"
              size="sm"
              onPress={() => handle(item, "approve")}
              loading={busy === item.id}
              disabled={!!busy && busy !== item.id}
              style={styles.action}
            />
            <Button
              title="Decline"
              size="sm"
              variant="outline"
              onPress={() => handle(item, "decline")}
              disabled={!!busy}
              style={styles.action}
            />
          </View>
        </Animated.View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  centered: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  list: { padding: 20, gap: 10 },
  row: {
    borderWidth: 1,
    borderRadius: 16,
    borderCurve: "continuous",
    padding: 12,
    gap: 12,
  },
  person: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  name: { fontSize: 16, fontWeight: "700" },
  handle: { fontSize: 13, marginTop: 1 },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1 },
  empty: { alignItems: "center", gap: 8, maxWidth: 300 },
  emptyTitle: { fontSize: 17, fontWeight: "700", marginTop: 4 },
  emptyText: { fontSize: 14, lineHeight: 20, textAlign: "center" },
});
