import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import {
  Alert,
  Animated,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/ui/Text";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "../../../firebaseConfig";
import FragranceImage from "../../components/FragranceImage";
import Avatar from "../../components/ui/Avatar";
import { fonts } from "../../constants/fonts";
import { brand } from "../../constants/theme";
import { useContentMenu } from "../../hooks/useContentMenu";
import { openProfile } from "../../lib/navigation";
import {
  deleteStory,
  getCachedStoryGroups,
  markStorySeen,
  StoryGroup,
} from "../../lib/stories";

const STORY_MS = 5000;
const ACCENT = brand.mist; // small accent text on dark; the viewer is always dark

type Position = { group: number; story: number };

// Where to go after a tap or when a story finishes. Returns null when
// there's nothing left, which closes the viewer.
function step(groups: StoryGroup[], pos: Position, dir: 1 | -1): Position | null {
  const count = groups[pos.group].stories.length;
  if (dir === 1) {
    if (pos.story + 1 < count) return { group: pos.group, story: pos.story + 1 };
    if (pos.group + 1 < groups.length) return { group: pos.group + 1, story: 0 };
    return null;
  }
  if (pos.story > 0) return { group: pos.group, story: pos.story - 1 };
  if (pos.group > 0) return { group: pos.group - 1, story: 0 };
  return { group: 0, story: 0 }; // already at the very first story: restart it
}

function timeAgo(date: Date) {
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  return `${Math.floor(minutes / 60)}h`;
}

export default function StoryViewerScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const insets = useSafeAreaInsets();
  // A snapshot of what the Feed loaded, so the list can't shift mid-viewing.
  const [groups, setGroups] = useState(() => getCachedStoryGroups());
  const [pos, setPos] = useState<Position>(() => ({
    group: Math.max(0, groups.findIndex((g) => g.userId === userId)),
    story: 0,
  }));
  const [progress] = useState(() => new Animated.Value(0));
  // Where the progress bar resumes from after a pause (0 to 1).
  const [resumeAt, setResumeAt] = useState(0);
  const [held, setHeld] = useState(false);

  const group = groups[pos.group];
  const story = group?.stories[pos.story];
  const isMine = story?.userId === auth.currentUser?.uid;

  const menu = useContentMenu(() => router.back());
  const paused = held || menu.isOpen;

  const goTo = (dir: 1 | -1) => {
    const next = step(groups, pos, dir);
    if (!next) {
      router.back();
      return;
    }
    setResumeAt(0);
    setPos(next);
  };

  // Run the progress bar for the current story; move on when it fills.
  useEffect(() => {
    if (!story || paused) return;
    markStorySeen(story.id);
    progress.setValue(resumeAt);
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: STORY_MS * (1 - resumeAt),
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (!finished) return;
      const next = step(groups, pos, 1);
      if (!next) {
        router.back();
      } else {
        setResumeAt(0);
        setPos(next);
      }
    });
    return () => anim.stop();
  }, [story, paused, resumeAt, progress, groups, pos]);

  // Holding a finger down pauses, like on Instagram.
  const pause = () => {
    progress.stopAnimation((value) => setResumeAt(value));
    setHeld(true);
  };

  const openMenu = () => {
    if (!story || !group) return;
    progress.stopAnimation((value) => setResumeAt(value));
    if (isMine) {
      menu.openOptions([
        {
          label: "Delete story",
          destructive: true,
          onPress: async () => {
            try {
              await deleteStory(story.id);
              const remaining = getCachedStoryGroups();
              if (remaining.length === 0) {
                router.back();
                return;
              }
              setGroups(remaining);
              setResumeAt(0);
              setPos({ group: Math.min(pos.group, remaining.length - 1), story: 0 });
            } catch (error) {
              console.error("Error deleting story:", error);
              Alert.alert("Couldn't delete story", "Please try again.");
            }
          },
        },
      ]);
    } else {
      menu.open({
        target: { type: "story", storyId: story.id, targetUserId: story.userId },
        user: {
          id: story.userId,
          displayName: story.displayName,
          photoURL: story.userPhotoURL,
        },
      });
    }
  };

  if (!group || !story) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={styles.brand}>This story is no longer available.</Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 16 }}>
          <Text style={[styles.brand, { color: ACCENT }]}>Close</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 8 }]}>
      {/* One bar per story from this person; the current one fills up. */}
      <View style={styles.bars}>
        {group.stories.map((s, i) => (
          <View key={s.id} style={styles.barTrack}>
            {i < pos.story ? (
              <View style={[styles.barFill, { width: "100%" }]} />
            ) : i === pos.story ? (
              <Animated.View
                style={[
                  styles.barFill,
                  {
                    width: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: ["0%", "100%"],
                    }),
                  },
                ]}
              />
            ) : null}
          </View>
        ))}
      </View>

      <View style={styles.header}>
        <Pressable
          style={styles.author}
          onPress={() => {
            router.back();
            openProfile(story.userId);
          }}
        >
          <Avatar name={story.displayName} photoURL={story.userPhotoURL} size={34} />
          <Text style={styles.authorName} numberOfLines={1}>
            {isMine ? "Your story" : story.displayName}
          </Text>
          <Text style={styles.time}>{timeAgo(story.createdAt)}</Text>
        </Pressable>
        <Pressable onPress={openMenu} hitSlop={10} accessibilityLabel="More options">
          <Ionicons name="ellipsis-horizontal" size={22} color={brand.white} />
        </Pressable>
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          accessibilityLabel="Close"
          style={{ marginLeft: 16 }}
        >
          <Ionicons name="close" size={26} color={brand.white} />
        </Pressable>
      </View>

      {/* Tap left to go back, right to go forward; hold anywhere to pause. */}
      <View style={styles.body}>
        <View style={styles.content} pointerEvents="none">
          <FragranceImage
            uri={story.photoURL}
            name={story.fragranceName}
            brand={story.brand}
            style={styles.image}
          />
          <Text style={styles.kicker}>WEARING TODAY</Text>
          <Text style={styles.fragranceName}>{story.fragranceName}</Text>
          {story.brand ? <Text style={styles.brand}>{story.brand}</Text> : null}
          {story.note ? <Text style={styles.note}>“{story.note}”</Text> : null}
        </View>
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View style={styles.tapZones}>
            <Pressable
              style={{ flex: 1 }}
              onPress={() => goTo(-1)}
              onLongPress={pause}
              onPressOut={() => setHeld(false)}
              accessibilityLabel="Previous"
            />
            <Pressable
              style={{ flex: 2 }}
              onPress={() => goTo(1)}
              onLongPress={pause}
              onPressOut={() => setHeld(false)}
              accessibilityLabel="Next"
            />
          </View>
        </View>
      </View>
      {menu.sheet}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brand.black },
  centered: { alignItems: "center", justifyContent: "center" },
  bars: { flexDirection: "row", gap: 4, paddingHorizontal: 10 },
  barTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.3)",
    overflow: "hidden",
  },
  barFill: { height: 3, backgroundColor: brand.white },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  author: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  authorName: { color: brand.white, fontSize: 15, fontWeight: "600", flexShrink: 1 },
  time: { color: brand.textMuted, fontSize: 13 },
  body: { flex: 1 },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingBottom: 60,
  },
  image: { width: "78%", aspectRatio: 1, borderRadius: 24, marginBottom: 28 },
  kicker: {
    color: ACCENT,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  fragranceName: {
    fontFamily: fonts.semiBold,
    color: brand.white,
    fontSize: 28,
    textAlign: "center",
  },
  brand: { color: brand.textMuted, fontSize: 16, marginTop: 4, textAlign: "center" },
  note: {
    color: brand.white,
    fontSize: 16,
    lineHeight: 23,
    marginTop: 18,
    textAlign: "center",
    fontStyle: "italic",
  },
  tapZones: { flex: 1, flexDirection: "row" },
});
