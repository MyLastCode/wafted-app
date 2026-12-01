import { Feather, Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { collection, getDocs, query, where } from "firebase/firestore";
import { useCallback, useState } from "react";
import {
  Alert,
  Dimensions,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/ui/Text";
import Chip from "../../components/ui/Chip";
import {
  SCENT_FAMILIES,
  ScentFamily,
  scentFamiliesOf,
} from "../../lib/scentFamily";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { auth, db } from "../../../firebaseConfig";
import { BottleCard } from "../../components/liveliness/BottleCard";
import { SegmentedControl } from "../../components/liveliness/SegmentedControl";
import { Signature4 } from "../../components/liveliness/Signature4";
import MyPostRow from "../../components/MyPostRow";
import { MilestoneCelebration } from "../../components/MilestoneCelebration";
import { YearInScentBanner } from "../../components/YearInScentBanner";
import { waitForAddReward } from "../../components/liveliness/AddReward";
import { ProfileStats } from "../../components/ProfileStats";
import {
  ShareProfileSheet,
  ShareProfileTarget,
} from "../../components/ShareProfileSheet";
import { SkeletonBlock } from "../../components/SkeletonBlock";
import { useHiddenIds, useUndoToast } from "../../components/UndoToast";
import Avatar from "../../components/ui/Avatar";
import Button from "../../components/ui/Button";
import { fonts } from "../../constants/fonts";
import { ThemeColors } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { deletePostWithComments } from "../../lib/deleteAccount";
import { milestoneToCelebrate } from "../../lib/milestones";
import { setPreference, usePreferences } from "../../lib/preferences";
import { loadIncomingRequests } from "../../lib/privacy";
import {
  fetchCollection,
  Fragrance,
  getCachedCollection,
  Profile,
} from "../../services/collectionCache";

const GRID_COLUMNS = 3;
const GRID_GAP = 10;
const SCREEN_WIDTH = Dimensions.get("window").width;
const GRID_ITEM_SIZE = Math.floor(
  (SCREEN_WIDTH - 40 - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS,
);
// Shelf view: four standing bottles per glass shelf.
const SHELF_PER_ROW = 4;
const SHELF_GAP = 8;
const SHELF_ITEM_W = Math.floor(
  (SCREEN_WIDTH - 40 - SHELF_GAP * (SHELF_PER_ROW - 1)) / SHELF_PER_ROW,
);

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) rows.push(items.slice(i, i + size));
  return rows;
}

type MyPost = {
  id: string;
  caption: string;
  photoURLs: string[];
  commentCount: number;
};

function CollectionSkeleton({ colors }: { colors: ThemeColors }) {
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <SkeletonBlock width={80} height={80} borderRadius={40} colors={colors} />
        <View style={{ marginLeft: 16, flex: 1 }}>
          <SkeletonBlock width="55%" height={22} colors={colors} />
          <SkeletonBlock
            width="80%"
            height={30}
            colors={colors}
            style={{ marginTop: 10 }}
          />
        </View>
      </View>
      <SkeletonBlock width="100%" height={12} colors={colors} style={{ marginTop: 20 }} />
      <SkeletonBlock width="65%" height={12} colors={colors} style={{ marginTop: 8 }} />
      <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
        <SkeletonBlock width={(SCREEN_WIDTH - 50) / 2} height={46} borderRadius={24} colors={colors} />
        <SkeletonBlock width={(SCREEN_WIDTH - 50) / 2} height={46} borderRadius={24} colors={colors} />
      </View>
      <View style={{ marginTop: 24, gap: GRID_GAP }}>
        {[0, 1, 2].map((row) => (
          <View key={row} style={{ flexDirection: "row", gap: GRID_GAP }}>
            {[0, 1, 2].map((col) => (
              <SkeletonBlock
                key={col}
                width={GRID_ITEM_SIZE}
                height={GRID_ITEM_SIZE}
                borderRadius={12}
                colors={colors}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

export default function CollectionScreen() {
  const router = useRouter();
  // Start from the cache so the screen paints instantly on revisit.
  const initial = getCachedCollection();
  const [fragrances, setFragrances] = useState<Fragrance[]>(
    initial?.fragrances ?? [],
  );
  const [profile, setProfile] = useState<Profile | null>(
    initial?.profile ?? null,
  );
  const [myPosts, setMyPosts] = useState<MyPost[]>([]);
  const [filter, setFilter] = useState<ScentFamily | "all">("all");
  // Only show the skeleton when there is nothing cached yet.
  const [loading, setLoading] = useState(!initial);
  const [refreshing, setRefreshing] = useState(false);
  // Collection size to celebrate (5, 10, 25...), or null when there's none.
  const [milestone, setMilestone] = useState<number | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareProfileTarget | null>(null);

  const { colors, theme } = useTheme();
  const styles = createStyles(colors);
  const showUndo = useUndoToast();
  // Items deleted with an Undo toast still pending (or just deleted).
  const hiddenIds = useHiddenIds();
  const shownFragrances = fragrances.filter((f) => !hiddenIds.has(f.id));
  const shownPosts = myPosts.filter((p) => !hiddenIds.has(p.id));

  const loadData = useCallback(async () => {
    try {
      const data = await fetchCollection();
      if (data) {
        setFragrances(data.fragrances);
        setProfile(data.profile);
        const reached = await milestoneToCelebrate(data.fragrances.length);
        if (reached) {
          // Let the bottle land in the tab first (when this add triggered it).
          await waitForAddReward();
          setMilestone(reached);
        }
      }
    } catch (error) {
      console.error("Error loading collection:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadMyPosts = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    try {
      const snap = await getDocs(
        query(collection(db, "posts"), where("userId", "==", uid)),
      );
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as any) }))
        .sort(
          (a, b) =>
            (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0),
        ) as MyPost[];
      setMyPosts(list);
    } catch (error) {
      console.error("Error loading my posts:", error);
    }
  }, []);

  // People waiting to follow you (private accounts only get these).
  const [requestCount, setRequestCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      loadData();
      loadMyPosts();
      loadIncomingRequests()
        .then((r) => setRequestCount(r.length))
        .catch(() => {});
    }, [loadData, loadMyPosts]),
  );

  // Disappears now; the real delete waits for the Undo toast to time out.
  const handleDeletePost = (post: MyPost) => {
    showUndo({
      message: "Post deleted",
      hideIds: [post.id],
      onCommit: async () => {
        await deletePostWithComments(post.id);
        setMyPosts((prev) => prev.filter((p) => p.id !== post.id));
      },
      onError: () => Alert.alert("Couldn't delete post", "Please try again."),
    });
  };

  // Grid | Shelf, remembered on this device. Grid is the default.
  const { collectionView: view } = usePreferences();
  const openDetail = (id: string) => router.push(`/detail/${id}`);

  const visibleFragrances =
    filter === "all"
      ? shownFragrances
      : shownFragrances.filter((f) => scentFamiliesOf(f).has(filter));

  // Pull-to-refresh: re-fetch the collection and posts together.
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadData(), loadMyPosts()]);
    setRefreshing(false);
  };

  const openFollowList = (type: "followers" | "following") => {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    router.push({ pathname: "/follows/[id]", params: { id: uid, type } });
  };

  if (loading) {
    return <CollectionSkeleton colors={colors} />;
  }

  return (
    <>
      <FlatList<Fragrance | Fragrance[]>
        // numColumns can't change on a mounted list, so each view gets its own.
        key={view}
        style={styles.container}
        data={
          view === "shelf"
            ? chunk(visibleFragrances, SHELF_PER_ROW)
            : visibleFragrances
        }
        keyExtractor={(item) =>
          Array.isArray(item) ? `shelf-${item[0]?.id}` : item.id
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        }
        numColumns={view === "shelf" ? 1 : GRID_COLUMNS}
        columnWrapperStyle={
          view === "grid" && visibleFragrances.length > 0
            ? { gap: GRID_GAP, marginBottom: GRID_GAP + 6 }
            : undefined
        }
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <Animated.View entering={FadeIn.duration(400)}>
            <View style={styles.profileRow}>
              <Avatar
                name={profile?.displayName}
                photoURL={profile?.photoURL}
                size={80}
              />
              <View style={styles.profileStats}>
                <Text style={styles.displayName} numberOfLines={1}>
                  {profile?.displayName || "Add your name"}
                </Text>
                {profile?.username ? (
                  <Text style={[styles.handle, { color: colors.secondaryText }]} numberOfLines={1}>
                    @{profile.username}
                  </Text>
                ) : null}
                <ProfileStats
                  inline
                  fragranceCount={shownFragrances.length}
                  followerCount={profile?.followerCount ?? 0}
                  followingCount={profile?.followingCount ?? 0}
                  colors={colors}
                  onPressFollowers={() => openFollowList("followers")}
                  onPressFollowing={() => openFollowList("following")}
                />
              </View>
            </View>

            {profile?.bio ? (
              <Text style={styles.bio}>{profile.bio}</Text>
            ) : (
              <Text style={styles.bioPlaceholder}>
                Add a short bio to introduce your collection.
              </Text>
            )}

            <View style={styles.actionRow}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Edit Profile"
                  variant="outline"
                  onPress={() => router.push("/profile")}
                  style={styles.actionButton}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Add Fragrance"
                  onPress={() => router.push("/add-fragrance")}
                  style={styles.actionButton}
                  icon={<Feather name="plus" size={18} color={colors.onAccent} />}
                />
              </View>
              <Pressable
                style={({ pressed }) => [
                  styles.shareButton,
                  pressed && { opacity: 0.85 },
                ]}
                onPress={() => {
                  const uid = auth.currentUser?.uid;
                  if (!uid) return;
                  setShareTarget({
                    userId: uid,
                    displayName: profile?.displayName,
                    photoURL: profile?.photoURL,
                  });
                }}
                accessibilityRole="button"
                accessibilityLabel="Share profile"
              >
                <Ionicons name="qr-code-outline" size={20} color={colors.text} />
              </Pressable>
            </View>

            {requestCount > 0 ? (
              <Animated.View entering={FadeIn.duration(250)}>
                <Pressable
                  style={({ pressed }) => [styles.requestsPill, pressed && { opacity: 0.8 }]}
                  onPress={() => router.push("/follow-requests")}
                  accessibilityRole="button"
                >
                  <View style={styles.requestsDot} />
                  <Text style={styles.requestsText}>
                    {requestCount} follow {requestCount === 1 ? "request" : "requests"}
                  </Text>
                  <Ionicons name="chevron-forward" size={16} color={colors.accentText} />
                </Pressable>
              </Animated.View>
            ) : null}

            <YearInScentBanner fragrances={shownFragrances} />

            {/* The Shelf is the show-off view: just the bottles. */}
            {view === "grid" ? (
            <Signature4
              title="Signature 4"
              ids={profile?.signature4 ?? []}
              fragrances={shownFragrances}
              onEdit={() => router.push("/profile")}
              onOpen={openDetail}
            />
            ) : null}

            {shownFragrances.length > 0 ? (
              <View style={styles.viewToggle}>
                <SegmentedControl
                  value={view}
                  onChange={(v) => setPreference("collectionView", v)}
                  options={[
                    {
                      value: "grid",
                      label: "Grid",
                      icon: (c) => (
                        <MaterialCommunityIcons name="view-grid-outline" size={16} color={c} />
                      ),
                    },
                    {
                      value: "shelf",
                      label: "Shelf",
                      icon: (c) => (
                        <MaterialCommunityIcons name="bookshelf" size={16} color={c} />
                      ),
                    },
                  ]}
                />
              </View>
            ) : null}

            {shownFragrances.length > 0 && view === "grid" ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterRow}
                style={styles.filterScroll}
              >
                <Chip
                  label="All"
                  selected={filter === "all"}
                  onPress={() => setFilter("all")}
                />
                {SCENT_FAMILIES.map((f) => (
                  <Chip
                    key={f.key}
                    label={f.label}
                    dotColor={f.dotColor}
                    selected={filter === f.key}
                    onPress={() => setFilter(f.key)}
                  />
                ))}
              </ScrollView>
            ) : (
              <View style={styles.gridDivider} />
            )}
          </Animated.View>
        }
        ListEmptyComponent={
          shownFragrances.length > 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>
                No{" "}
                {SCENT_FAMILIES.find((f) => f.key === filter)?.label.toLowerCase()}{" "}
                fragrances in your collection yet.
              </Text>
            </View>
          ) : (
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons name="flask-outline" size={36} color={colors.accent} />
            </View>
            <Text style={styles.emptyTitle}>Your collection is empty</Text>
            <Text style={styles.emptyText}>
              Add your first fragrance to start building your collection.
            </Text>
          </View>
          )
        }
        renderItem={({ item, index }) =>
          Array.isArray(item) ? (
            <Animated.View
              entering={FadeInDown.delay(Math.min(index, 8) * 40).duration(300)}
              style={styles.shelfRow}
            >
              {/* The glass shelf the bottles stand on, level with their base. */}
              <View
                style={[
                  styles.glassShelf,
                  {
                    backgroundColor: theme === "dark" ? "rgba(255,255,255,0.14)" : "#FFFFFF",
                    borderColor: colors.text,
                  },
                ]}
              />
              <View style={styles.shelfBottles}>
                {item.map((f) => (
                  <BottleCard
                    key={f.id}
                    type="shelf"
                    fragrance={f}
                    width={SHELF_ITEM_W}
                    onPress={() => openDetail(f.id)}
                  />
                ))}
              </View>
            </Animated.View>
          ) : (
            <Animated.View
              entering={FadeInDown.delay(Math.min(index, 12) * 40).duration(300)}
              style={styles.gridItem}
            >
              <BottleCard
                type="grid"
                fragrance={item}
                size={GRID_ITEM_SIZE}
                onPress={() => openDetail(item.id)}
              />
            </Animated.View>
          )
        }
        ListFooterComponent={
          shownPosts.length > 0 ? (
            <View style={styles.postsSection}>
              <View style={styles.postsHeader}>
                <Text style={styles.postsTitle}>My Posts</Text>
                <Text style={styles.postsCount}>
                  {shownPosts.length} {shownPosts.length === 1 ? "post" : "posts"}
                </Text>
              </View>
              <View style={{ gap: 12 }}>
                {shownPosts.map((post) => (
                  <MyPostRow
                    key={post.id}
                    caption={post.caption}
                    photoURL={post.photoURLs?.[0] ?? null}
                    photoCount={post.photoURLs?.length ?? 0}
                    commentCount={post.commentCount ?? 0}
                    onPress={() => router.push(`/post/${post.id}`)}
                    onEdit={() =>
                      router.push({
                        pathname: "/new-post",
                        params: { postId: post.id },
                      })
                    }
                    onDelete={() => handleDeletePost(post)}
                  />
                ))}
              </View>
            </View>
          ) : undefined
        }
      />
      <MilestoneCelebration
        milestone={milestone}
        onClose={() => setMilestone(null)}
      />
      <ShareProfileSheet
        target={shareTarget}
        isSelf
        onClose={() => setShareTarget(null)}
      />
    </>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    listContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
    profileRow: {
      flexDirection: "row",
      alignItems: "center",
      marginBottom: 16,
    },
    profileStats: { marginLeft: 16, flex: 1, gap: 6 },
    displayName: {
      fontFamily: fonts.semiBold,
      fontSize: 28,
      letterSpacing: -0.5,
      color: colors.text,
    },
    handle: { fontSize: 14, marginTop: -6 },
    statCount: {
      fontSize: 14,
      color: colors.secondaryText,
      marginTop: 4,
    },
    bio: {
      fontSize: 14,
      color: colors.text,
      lineHeight: 20,
      marginBottom: 16,
    },
    bioPlaceholder: {
      fontSize: 14,
      color: colors.tertiaryText,
      fontStyle: "italic",
      lineHeight: 20,
      marginBottom: 16,
    },
    actionRow: {
      flexDirection: "row",
      gap: 10,
      marginBottom: 20,
    },
    // Equal halves: same height and padding on both buttons.
    actionButton: { paddingVertical: 12, paddingHorizontal: 12 },
    shareButton: {
      width: 46,
      borderRadius: 23,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    filterScroll: { marginHorizontal: -20, marginBottom: 14 },
    filterRow: { paddingHorizontal: 20, gap: 8, alignItems: "center" },
    gridDivider: {
      height: 1,
      backgroundColor: colors.divider,
      marginBottom: GRID_GAP + 4,
    },
    emptyState: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingTop: 40,
    },
    emptyIcon: {
      width: 80,
      height: 80,
      borderRadius: 40,
      backgroundColor: colors.accentBackground,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyTitle: {
      fontFamily: fonts.semiBold,
      fontSize: 20,
      color: colors.text,
      marginTop: 16,
    },
    emptyText: {
      fontSize: 14,
      color: colors.secondaryText,
      textAlign: "center",
      marginTop: 8,
      lineHeight: 20,
    },
    gridItem: { width: GRID_ITEM_SIZE },
    // Compact and left-aligned, like the Figma control.
    viewToggle: { width: 200, marginBottom: 14 },
    requestsPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      alignSelf: "flex-start",
      minHeight: 36,
      paddingHorizontal: 14,
      marginBottom: 16,
      borderRadius: 18,
      backgroundColor: colors.accentBackground,
    },
    requestsDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
    requestsText: { fontSize: 14, fontWeight: "600", color: colors.accentText },
    shelfRow: { marginTop: 8, marginBottom: 22 },
    shelfBottles: { flexDirection: "row", gap: SHELF_GAP },
    glassShelf: {
      position: "absolute",
      // Matches the bottle area height in BottleCard's shelf type.
      top: SHELF_ITEM_W * 1.15,
      left: 0,
      right: 0,
      height: 5,
      borderRadius: 3,
      borderWidth: 1.5,
      shadowColor: "#000",
      shadowOpacity: 0.12,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 3 },
      elevation: 2,
    },
    postsSection: { marginTop: 28 },
    postsHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 14,
    },
    postsTitle: {
      fontFamily: fonts.semiBold,
      fontSize: 20,
      color: colors.text,
    },
    postsCount: { fontSize: 13, color: colors.tertiaryText },
  });
}
