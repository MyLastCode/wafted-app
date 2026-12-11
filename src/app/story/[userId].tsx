import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, AppState, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { auth } from "../../../firebaseConfig";
import { BottomSheet } from "../../components/BottomSheet";
import { SpritzButton } from "../../components/liveliness/SpritzButton";
import { BreathingAura } from "../../components/stories/BreathingAura";
import { StoryProgressBars, useStoryTimer } from "../../components/stories/StoryPlayer";
import { StoryVisual } from "../../components/stories/StoryVisual";
import Avatar from "../../components/ui/Avatar";
import { Text } from "../../components/ui/Text";
import { AccordFamily } from "../../constants/accords";
import { fonts } from "../../constants/fonts";
import { motion } from "../../constants/motion";
import { brand } from "../../constants/theme";
import { ThemeOverride } from "../../context/ThemeContext";
import { useContentMenu } from "../../hooks/useContentMenu";
import { auraFamilies } from "../../lib/accordProfile";
import { openProfile } from "../../lib/navigation";
import {
  deleteStory,
  getCachedStoryGroups,
  loadMyStorySpritz,
  loadStorySpritzes,
  markStorySeen,
  spritzStory,
  Story,
  StoryGroup,
  StorySpritz,
  storyScentSource,
  unspritzStory,
} from "../../lib/stories";

const STORY_MS = 5000;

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

// The fragrance's accord families, for the aura behind the story.
// Older stories didn't copy them, so those read the bottle once.
function useStoryFamilies(story: Story | undefined) {
  const direct = useMemo(() => (story ? auraFamilies(story) : []), [story]);
  const [fetched, setFetched] = useState<{ id: string; families: AccordFamily[] } | null>(null);
  useEffect(() => {
    if (!story || direct.length > 0) return;
    let cancelled = false;
    storyScentSource(story).then((source) => {
      if (!cancelled) setFetched({ id: story.id, families: auraFamilies(source) });
    });
    return () => {
      cancelled = true;
    };
  }, [story, direct]);
  if (direct.length > 0 || !story) return direct;
  return fetched?.id === story.id ? fetched.families : [];
}

// "Wearing today" stories. Always on a dark stage: the fragrance's aura
// fills the screen and slowly breathes, the bottle (or today's photo)
// springs in, and friends can spritz it. Tap right/left to move, hold to
// pause (the chrome fades away so you can look).
export default function StoryViewerScreen() {
  return (
    <ThemeOverride theme="dark">
      <StoryViewer />
    </ThemeOverride>
  );
}

function StoryViewer() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  // A snapshot of what the Feed loaded, so the list can't shift mid-viewing.
  const [groups, setGroups] = useState(() => getCachedStoryGroups());
  const [pos, setPos] = useState<Position>(() => ({
    group: Math.max(0, groups.findIndex((g) => g.userId === userId)),
    story: 0,
  }));
  // Which way we last moved, so new content slides in from that side.
  const [dir, setDir] = useState<1 | -1>(1);
  const [held, setHeld] = useState(false);
  const [backgrounded, setBackgrounded] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const group = groups[pos.group];
  const story = group?.stories[pos.story];
  const isMine = story?.userId === auth.currentUser?.uid;
  const families = useStoryFamilies(story);

  const menu = useContentMenu(() => router.back());
  const paused = held || menu.isOpen || sheetOpen || backgrounded;

  const goTo = useCallback(
    (d: 1 | -1) => {
      const next = step(groups, pos, d);
      if (!next) {
        router.back();
        return;
      }
      setDir(d);
      setPos(next);
    },
    [groups, pos],
  );

  const progress = useStoryTimer({
    storyKey: story?.id ?? "none",
    durationMs: STORY_MS,
    paused: paused || !story,
    onEnd: () => goTo(1),
  });

  useEffect(() => {
    if (story) markStorySeen(story.id);
  }, [story]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setBackgrounded(s !== "active"));
    return () => sub.remove();
  }, []);

  // Spritz state: yours on someone else's story, or who spritzed yours.
  // Kept per story id, so moving on never shows the last story's state.
  const [spritzState, setSpritzState] = useState<{
    id: string;
    mine: StorySpritz | null;
    list: StorySpritz[];
  } | null>(null);
  const current = spritzState && story && spritzState.id === story.id ? spritzState : null;
  const mySpritz = current?.mine ?? null;
  const spritzes = current?.list ?? [];
  const setMySpritz = (mine: StorySpritz | null) => {
    if (story) setSpritzState({ id: story.id, mine, list: spritzes });
  };
  useEffect(() => {
    if (!story) return;
    let cancelled = false;
    const id = story.id;
    const load = isMine
      ? loadStorySpritzes(id).then((list) => ({ id, mine: null, list }))
      : loadMyStorySpritz(id).then((mine) => ({ id, mine, list: [] as StorySpritz[] }));
    load
      .then((result) => {
        if (!cancelled) setSpritzState(result);
      })
      .catch((e) => console.warn("Couldn't load story spritzes:", e));
    return () => {
      cancelled = true;
    };
  }, [story, isMine]);

  const toggleSpritz = async (emoji: string | null = null) => {
    if (!story) return;
    const before = mySpritz;
    const me = auth.currentUser;
    const optimistic: StorySpritz = {
      userId: me?.uid ?? "",
      displayName: me?.displayName ?? "",
      photoURL: null,
      emoji,
    };
    // Tap again to take it back; picking an emoji always (re)spritzes.
    const removing = !!before && emoji === null;
    setMySpritz(removing ? null : optimistic);
    try {
      if (removing) await unspritzStory(story.id);
      else await spritzStory(story.id, emoji);
    } catch (e) {
      console.error("Story spritz failed:", e);
      setMySpritz(before);
    }
  };

  const openMenu = () => {
    if (!story || !group) return;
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

  // Holding hides the chrome so you can just look.
  const chromeStyle = useAnimatedStyle(() => ({
    opacity: withTiming(held ? 0 : 1, { duration: 180 }),
  }));

  if (!group || !story) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={styles.house}>This story is no longer available.</Text>
        <Pressable onPress={() => router.back()} style={styles.closeEmpty}>
          <Text style={[styles.house, { color: brand.mist }]}>Close</Text>
        </Pressable>
      </View>
    );
  }

  const visualSize = Math.min(width * 0.74, height * 0.4, 360);

  return (
    <View style={styles.screen}>
      {/* The fragrance's aura, full-bleed, cross-fading between stories. */}
      <Animated.View
        key={`aura-${story.id}-${families.join()}`}
        entering={FadeIn.duration(reduceMotion ? motion.reducedFade.duration : 500)}
        exiting={FadeOut.duration(300)}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <BreathingAura families={families} width={width} height={height} surface={brand.black} />
      </Animated.View>
      <LinearGradient
        colors={["rgba(0,0,0,0.7)", "rgba(0,0,0,0)"]}
        style={[styles.scrimTop, { height: insets.top + 140 }]}
        pointerEvents="none"
      />
      <LinearGradient
        colors={["rgba(0,0,0,0)", "rgba(0,0,0,0.85)"]}
        style={styles.scrimBottom}
        pointerEvents="none"
      />

      {/* Tap left to go back, right to go forward; hold anywhere to pause. */}
      <View style={StyleSheet.absoluteFill}>
        <View style={styles.tapZones}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => goTo(-1)}
            onLongPress={() => setHeld(true)}
            onPressOut={() => setHeld(false)}
            delayLongPress={180}
            accessibilityRole="button"
            accessibilityLabel="Previous story"
          />
          <Pressable
            style={{ flex: 2 }}
            onPress={() => goTo(1)}
            onLongPress={() => setHeld(true)}
            onPressOut={() => setHeld(false)}
            delayLongPress={180}
            accessibilityRole="button"
            accessibilityLabel="Next story"
          />
        </View>
      </View>

      <StoryContent key={story.id} story={story} families={families} size={visualSize} dir={dir} />

      <Animated.View
        style={[styles.top, { paddingTop: insets.top + 8 }, chromeStyle]}
        pointerEvents="box-none"
      >
        <StoryProgressBars count={group.stories.length} index={pos.story} progress={progress} />
        <View style={styles.header}>
          <Pressable
            style={styles.author}
            onPress={() => {
              router.back();
              openProfile(story.userId);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Open ${story.displayName}'s profile`}
          >
            <View style={styles.authorRing}>
              <Avatar name={story.displayName} photoURL={story.userPhotoURL} size={32} />
            </View>
            <Text style={styles.authorName} numberOfLines={1}>
              {isMine ? "Your story" : story.displayName}
            </Text>
            <Text style={styles.time}>{timeAgo(story.createdAt)}</Text>
          </Pressable>
          <Pressable
            onPress={openMenu}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="More options"
          >
            <Ionicons name="ellipsis-horizontal" size={22} color={brand.white} />
          </Pressable>
          <Pressable
            onPress={() => router.back()}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={26} color={brand.white} />
          </Pressable>
        </View>
      </Animated.View>

      <Animated.View
        style={[styles.footer, { paddingBottom: insets.bottom + 14 }, chromeStyle]}
        pointerEvents="box-none"
      >
        {isMine ? (
          <Pressable
            onPress={() => setSheetOpen(true)}
            disabled={spritzes.length === 0}
            style={styles.spritzedBy}
            accessibilityRole="button"
            accessibilityLabel={
              spritzes.length === 0
                ? "No spritzes yet"
                : `${spritzes.length} ${spritzes.length === 1 ? "spritz" : "spritzes"}. Show who`
            }
          >
            {spritzes.length > 0 ? (
              <View style={styles.faces}>
                {spritzes.slice(0, 3).map((s, i) => (
                  <View key={s.userId} style={[styles.face, i > 0 && { marginLeft: -10 }]}>
                    <Avatar name={s.displayName} photoURL={s.photoURL} size={24} />
                  </View>
                ))}
              </View>
            ) : null}
            <Text style={styles.spritzedText}>
              {spritzes.length === 0
                ? "No spritzes yet"
                : `${spritzes.length} ${spritzes.length === 1 ? "spritz" : "spritzes"}`}
            </Text>
          </Pressable>
        ) : (
          <View style={styles.spritzPill}>
            <SpritzButton
              count={0}
              reacted={!!mySpritz}
              emoji={mySpritz?.emoji}
              onToggle={() => toggleSpritz(null)}
              onPick={(emoji) => toggleSpritz(emoji)}
            />
          </View>
        )}
      </Animated.View>

      <BottomSheet visible={sheetOpen} onClose={() => setSheetOpen(false)}>
        <Text style={styles.sheetTitle}>Spritzed by</Text>
        {spritzes.map((s) => (
          <View key={s.userId} style={styles.sheetRow}>
            <Avatar name={s.displayName} photoURL={s.photoURL} size={36} />
            <Text style={styles.sheetName} numberOfLines={1}>
              {s.displayName}
            </Text>
            {s.emoji ? <Text style={styles.sheetEmoji}>{s.emoji}</Text> : null}
          </View>
        ))}
      </BottomSheet>
      {menu.sheet}
    </View>
  );
}

// The bottle/photo springs in from the side we moved toward, then the
// words follow one after another.
function StoryContent({
  story,
  families,
  size,
  dir,
}: {
  story: Story;
  families: AccordFamily[];
  size: number;
  dir: 1 | -1;
}) {
  const reduceMotion = useReducedMotion();
  const enter = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => {
    if (reduceMotion) return;
    enter.set(withSpring(1, motion.spring.soft));
  }, [reduceMotion, enter]);
  const visualStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, enter.get() * 1.5),
    transform: [
      { translateX: (1 - enter.get()) * 36 * dir },
      { scale: 0.9 + 0.1 * enter.get() },
      { rotate: `${(1 - enter.get()) * 3 * dir}deg` },
    ],
  }));
  const textIn = (i: number) =>
    reduceMotion ? undefined : FadeInDown.delay(120 + i * 70).duration(320);

  return (
    <View style={styles.content} pointerEvents="none">
      <Animated.View style={[styles.visualShadow, visualStyle]}>
        <StoryVisual
          photoURL={story.photoURL}
          name={story.fragranceName}
          house={story.brand}
          families={families}
          size={size}
        />
      </Animated.View>
      <Animated.View entering={textIn(0)}>
        <Text style={styles.kicker}>WEARING TODAY</Text>
      </Animated.View>
      <Animated.View entering={textIn(1)}>
        <Text style={styles.fragranceName} numberOfLines={2}>
          {story.fragranceName}
        </Text>
      </Animated.View>
      {story.brand ? (
        <Animated.View entering={textIn(2)}>
          <Text style={styles.house}>{story.brand}</Text>
        </Animated.View>
      ) : null}
      {story.note ? (
        <Animated.View entering={textIn(3)} style={styles.noteBubble}>
          <Text style={styles.note}>“{story.note}”</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: brand.black },
  centered: { alignItems: "center", justifyContent: "center" },
  closeEmpty: { marginTop: 16, padding: 12 },
  scrimTop: { position: "absolute", left: 0, right: 0, top: 0 },
  scrimBottom: { position: "absolute", left: 0, right: 0, bottom: 0, height: "45%" },
  tapZones: { flex: 1, flexDirection: "row" },
  top: { position: "absolute", left: 0, right: 0, top: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 14,
    paddingRight: 4,
    paddingTop: 8,
  },
  author: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  authorRing: { padding: 2, borderRadius: 20, borderWidth: 2, borderColor: brand.trailMint },
  authorName: { color: brand.white, fontSize: 15, fontWeight: "600", flexShrink: 1 },
  time: { color: brand.textMuted, fontSize: 13 },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  content: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingBottom: 40,
  },
  visualShadow: {
    marginBottom: 26,
    borderRadius: 24,
    shadowColor: brand.black,
    shadowOpacity: 0.5,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  kicker: {
    color: brand.mist,
    fontFamily: fonts.semiBold,
    fontSize: 12,
    letterSpacing: 1.6,
    marginBottom: 8,
  },
  fragranceName: {
    fontFamily: fonts.semiBold,
    color: brand.white,
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: -0.6,
    textAlign: "center",
  },
  house: { color: brand.textMuted, fontSize: 16, marginTop: 4, textAlign: "center" },
  noteBubble: {
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    maxWidth: 320,
  },
  note: { color: brand.white, fontSize: 16, lineHeight: 23, textAlign: "center" },
  footer: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    paddingTop: 12,
  },
  spritzPill: {
    paddingHorizontal: 20,
    minHeight: 48,
    justifyContent: "center",
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  spritzedBy: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  faces: { flexDirection: "row" },
  face: { borderRadius: 14, borderWidth: 2, borderColor: brand.graphite },
  spritzedText: { color: brand.white, fontSize: 14, fontWeight: "500" },
  sheetTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 18,
    color: brand.white,
    marginBottom: 8,
    paddingHorizontal: 20,
  },
  sheetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  sheetName: { flex: 1, color: brand.white, fontSize: 15 },
  sheetEmoji: { fontSize: 20 },
});
