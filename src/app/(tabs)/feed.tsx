import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/ui/Text";
import { auth } from "../../../firebaseConfig";
import { AnimatedPressable } from "../../components/AnimatedPressable";
import { FadeInItem } from "../../components/FadeInItem";
import { PhotoCarousel } from "../../components/PhotoCarousel";
import { SkeletonBlock } from "../../components/SkeletonBlock";
import { StoriesRow } from "../../components/StoriesRow";
import { SpritzButton } from "../../components/liveliness/SpritzButton";
import { useHiddenIds } from "../../components/UndoToast";
import Avatar from "../../components/ui/Avatar";
import { fonts } from "../../constants/fonts";
import { ThemeColors } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { useContentMenu } from "../../hooks/useContentMenu";
import { loadBlockedIds } from "../../lib/moderation";
import { openProfile } from "../../lib/navigation";
import {
  fetchStoryGroups,
  getCachedStoryGroups,
  loadSeenStoryIds,
  StoryGroup,
} from "../../lib/stories";
import { getCachedCollection } from "../../services/collectionCache";
import { fetchFeed, getCachedPosts, Post } from "../../services/feedCache";
import {
  addSpritz,
  changeSpritzEmoji,
  loadMySpritzes,
  removeSpritz,
  SpritzState,
} from "../../services/spritz";

function timeAgo(date: Date | null) {
  if (!date) return "";
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function FeedSkeleton({ colors }: { colors: ThemeColors }) {
  return (
    <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>
      {[0, 1].map((i) => (
        <View key={i} style={{ marginBottom: 28 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              marginBottom: 10,
            }}
          >
            <SkeletonBlock
              width={36}
              height={36}
              borderRadius={18}
              colors={colors}
            />
            <View style={{ marginLeft: 10 }}>
              <SkeletonBlock width={100} height={13} colors={colors} />
              <SkeletonBlock
                width={56}
                height={10}
                colors={colors}
                style={{ marginTop: 6 }}
              />
            </View>
          </View>
          <SkeletonBlock
            width="100%"
            height={300}
            borderRadius={14}
            colors={colors}
          />
          <SkeletonBlock
            width="60%"
            height={16}
            colors={colors}
            style={{ marginTop: 14 }}
          />
        </View>
      ))}
    </View>
  );
}

export default function FeedScreen() {
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>(getCachedPosts() ?? []);
  const hiddenIds = useHiddenIds();
  // Only show the skeleton when there is nothing cached to display yet.
  const [loading, setLoading] = useState(!getCachedPosts());
  const [refreshing, setRefreshing] = useState(false);
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>(
    getCachedStoryGroups(),
  );
  const [seenStoryIds, setSeenStoryIds] = useState<Set<string>>(new Set());
  const myUid = auth.currentUser?.uid;
  // Your own name/photo for the "Your story" bubble.
  const myProfile = getCachedCollection()?.profile;

  const menu = useContentMenu((blockedId) =>
    setPosts((prev) => prev.filter((p) => p.userId !== blockedId)),
  );

  const { colors } = useTheme();
  const cardStyles = styles(colors);

  // Which posts I've spritzed (and with which quick reaction).
  const [mySpritzes, setMySpritzes] = useState<Map<string, SpritzState>>(new Map());
  // One write per post at a time, so fast double-taps can't double-count.
  const spritzInFlight = useRef(new Set<string>());

  const loadPosts = useCallback(async () => {
    try {
      const [feed, blocked] = await Promise.all([fetchFeed(), loadBlockedIds()]);
      const visible = feed.filter((p) => !blocked.has(p.userId));
      setPosts(visible);
      loadMySpritzes(visible.map((p) => p.id))
        .then(setMySpritzes)
        .catch((e) => console.error("Error loading spritzes:", e));
    } catch (error) {
      console.error("Error loading feed:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  // Stories load separately so a problem with them never breaks the Feed.
  const loadStories = useCallback(async () => {
    try {
      const [groups, seen] = await Promise.all([
        fetchStoryGroups(),
        loadSeenStoryIds(),
      ]);
      setStoryGroups(groups);
      // A new Set object so React notices the change and redraws the rings.
      setSeenStoryIds(new Set(seen));
    } catch (error) {
      console.error("Error loading stories:", error);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadPosts();
      loadStories();
    }, [loadPosts, loadStories]),
  );

  const applySpritz = (postId: string, state: SpritzState, countBy: number) => {
    setMySpritzes((prev) => new Map(prev).set(postId, state));
    if (countBy !== 0) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? { ...p, spritzCount: Math.max(0, (p.spritzCount ?? 0) + countBy) }
            : p,
        ),
      );
    }
  };

  // Optimistic: the button and count change at once; both roll back if the
  // write fails.
  const runSpritz = (
    postId: string,
    next: SpritzState,
    countBy: number,
    write: () => Promise<void>,
  ) => {
    if (spritzInFlight.current.has(postId)) return;
    const before = mySpritzes.get(postId) ?? { spritzed: false, emoji: null };
    spritzInFlight.current.add(postId);
    applySpritz(postId, next, countBy);
    write()
      .catch((error) => {
        console.error("Error saving spritz:", error);
        applySpritz(postId, before, -countBy);
      })
      .finally(() => spritzInFlight.current.delete(postId));
  };

  const toggleSpritz = (postId: string) => {
    const spritzed = mySpritzes.get(postId)?.spritzed ?? false;
    if (spritzed) {
      runSpritz(postId, { spritzed: false, emoji: null }, -1, () => removeSpritz(postId));
    } else {
      runSpritz(postId, { spritzed: true, emoji: null }, 1, () => addSpritz(postId, null));
    }
  };

  const pickReaction = (postId: string, emoji: string) => {
    const spritzed = mySpritzes.get(postId)?.spritzed ?? false;
    if (spritzed) {
      runSpritz(postId, { spritzed: true, emoji }, 0, () => changeSpritzEmoji(postId, emoji));
    } else {
      runSpritz(postId, { spritzed: true, emoji }, 1, () => addSpritz(postId, emoji));
    }
  };

  // Pull-to-refresh: drag the list down to re-fetch.
  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadPosts(), loadStories()]);
    setRefreshing(false);
  };

  if (loading) {
    return <FeedSkeleton colors={colors} />;
  }

  return (
    <>
      <FlatList
        style={cardStyles.container}
        contentContainerStyle={cardStyles.listContent}
        data={posts.filter((p) => !hiddenIds.has(p.id))}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <StoriesRow
            groups={storyGroups}
            seenIds={seenStoryIds}
            myUid={myUid}
            myName={myProfile?.displayName || "You"}
            myPhotoURL={myProfile?.photoURL ?? null}
            colors={colors}
            onOpen={(userId) =>
              router.push({ pathname: "/story/[userId]", params: { userId } })
            }
            onAdd={() => router.push("/share-story")}
          />
        }
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={colors.accent}
            colors={[colors.accent]}
          />
        }
        ListEmptyComponent={
          <View style={cardStyles.emptyState}>
            <View style={cardStyles.emptyIcon}>
              <Ionicons name="newspaper-outline" size={36} color={colors.accent} />
            </View>
            <Text style={cardStyles.emptyTitle}>No posts yet</Text>
            <Text style={cardStyles.emptyText}>
              Be the first to post about a fragrance using the + button at the top.
            </Text>
          </View>
        }
        renderItem={({ item, index }) => (
          <FadeInItem index={index} style={cardStyles.card}>
            <View style={cardStyles.postHeaderRow}>
              <AnimatedPressable
                style={cardStyles.postHeader}
                onPress={() => openProfile(item.userId)}
                scaleTo={0.98}
              >
                <Avatar name={item.displayName} photoURL={item.userPhotoURL} size={36} />
                <View style={cardStyles.postHeaderText}>
                  <Text style={cardStyles.displayName}>{item.displayName}</Text>
                  <Text style={cardStyles.timeAgo}>
                    {timeAgo(item.createdAt?.toDate?.() ?? null)}
                  </Text>
                </View>
              </AnimatedPressable>
              {item.userId !== myUid ? (
                <Pressable
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="More options"
                  onPress={() =>
                    menu.open({
                      target: {
                        type: "post",
                        postId: item.id,
                        targetUserId: item.userId,
                      },
                      user: {
                        id: item.userId,
                        displayName: item.displayName,
                        photoURL: item.userPhotoURL,
                      },
                    })
                  }
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={20}
                    color={colors.secondaryText}
                  />
                </Pressable>
              ) : null}
            </View>

            <PhotoCarousel photos={item.photoURLs || []} colors={colors} />

            <View style={cardStyles.actionsRow}>
              <SpritzButton
                count={item.spritzCount ?? 0}
                reacted={mySpritzes.get(item.id)?.spritzed ?? false}
                emoji={mySpritzes.get(item.id)?.emoji}
                onToggle={() => toggleSpritz(item.id)}
                onPick={(emoji) => pickReaction(item.id, emoji)}
              />
              <AnimatedPressable
                style={cardStyles.commentButton}
                onPress={() => router.push(`/post/${item.id}`)}
                scaleTo={0.97}
                accessibilityLabel={
                  item.commentCount ? `${item.commentCount} comments` : "Add a comment"
                }
              >
                <Ionicons name="chatbubble-outline" size={21} color={colors.text} />
                <Text style={cardStyles.actionText}>
                  {item.commentCount ? String(item.commentCount) : "Comment"}
                </Text>
              </AnimatedPressable>
            </View>

            <Text style={cardStyles.caption}>{item.caption}</Text>
            {item.description ? (
              <Text style={cardStyles.description}>{item.description}</Text>
            ) : null}
          </FadeInItem>
        )}
      />
      {menu.sheet}
    </>
  );
}

function styles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    listContent: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40 },
    card: {
      marginBottom: 28,
    },
    postHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 12,
    },
    postHeader: {
      flexDirection: "row",
      alignItems: "center",
      flex: 1,
    },
    postHeaderText: { marginLeft: 10 },
    displayName: { fontSize: 14, fontWeight: "600", color: colors.text },
    timeAgo: { fontSize: 12, color: colors.tertiaryText, marginTop: 1 },
    actionsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 22,
      marginTop: 12,
      marginBottom: 8,
    },
    commentButton: { flexDirection: "row", alignItems: "center", gap: 6 },
    actionText: { fontSize: 14, fontWeight: "500", color: colors.text },
    caption: {
      fontFamily: fonts.semiBold,
      fontSize: 16,
      color: colors.text,
      lineHeight: 22,
    },
    description: {
      fontSize: 14,
      color: colors.secondaryText,
      lineHeight: 20,
      marginTop: 4,
    },
    emptyState: {
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingTop: 60,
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
  });
}
