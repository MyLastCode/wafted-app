import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  FadeInRight,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { motion } from "../constants/motion";
import { Text } from "./ui/Text";
import { brand, ThemeColors } from "../constants/theme";
import { hasUnseen, StoryGroup } from "../lib/stories";
import Avatar from "./ui/Avatar";

const AVATAR = 60;
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// The row of story bubbles at the top of the Feed. A glowing mint ring
// means there's something you haven't watched yet.
export function StoriesRow({
  groups,
  seenIds,
  myUid,
  myName,
  myPhotoURL,
  colors,
  onOpen,
  onAdd,
}: {
  groups: StoryGroup[];
  seenIds: Set<string>;
  myUid: string | undefined;
  myName: string;
  myPhotoURL: string | null;
  colors: ThemeColors;
  onOpen: (userId: string) => void;
  onAdd: () => void;
}) {
  const styles = createStyles(colors);
  const reduceMotion = useReducedMotion();
  const myGroup = groups.find((g) => g.userId === myUid);
  const others = groups.filter((g) => g.userId !== myUid);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.scroller}
    >
      {/* Your bubble: opens your story if you have one, otherwise adds one. */}
      <View style={styles.item}>
        {/* The "+" badge sits on top of the avatar but is a sibling of its
            button, not a child: a button can't contain another button. */}
        <View>
          <Pressable
            onPress={() => (myGroup ? onOpen(myGroup.userId) : onAdd())}
            accessibilityRole="button"
            accessibilityLabel={myGroup ? "View your story" : "Share what you're wearing"}
          >
            <Ring
              active={!!myGroup && hasUnseen(myGroup, seenIds)}
              hasStory={!!myGroup}
              colors={colors}
            >
              <Avatar name={myName} photoURL={myPhotoURL} size={AVATAR} />
            </Ring>
          </Pressable>
          <Pressable
            style={styles.addBadge}
            onPress={onAdd}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Share what you're wearing"
          >
            <Ionicons name="add" size={14} color={colors.onAccent} />
          </Pressable>
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {myGroup ? "Your story" : "Wearing today"}
        </Text>
      </View>

      {others.map((group, i) => (
        <AnimatedPressable
          key={group.userId}
          entering={reduceMotion ? undefined : FadeInRight.delay(60 + i * motion.stagger).springify().damping(18)}
          style={styles.item}
          onPress={() => onOpen(group.userId)}
          accessibilityRole="button"
          accessibilityLabel={`View ${group.displayName}'s story`}
        >
          <Ring active={hasUnseen(group, seenIds)} hasStory colors={colors}>
            <Avatar
              name={group.displayName}
              photoURL={group.userPhotoURL}
              size={AVATAR}
            />
          </Ring>
          <Text style={styles.name} numberOfLines={1}>
            {group.displayName}
          </Text>
        </AnimatedPressable>
      ))}
    </ScrollView>
  );
}

// Unseen: a Trail Mint → Mist gradient ring that breathes a little.
// Seen: a quiet hairline. No story: no ring.
function Ring({
  active,
  hasStory,
  colors,
  children,
}: {
  active: boolean;
  hasStory: boolean;
  colors: ThemeColors;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const glow = useSharedValue(0);
  useEffect(() => {
    if (!active || reduceMotion) {
      cancelAnimation(glow);
      glow.set(0);
      return;
    }
    glow.set(withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(glow);
  }, [active, reduceMotion, glow]);
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + 0.03 * glow.get() }] }));

  if (active) {
    return (
      <Animated.View style={ringStyle}>
        <LinearGradient
          colors={[brand.trailMint, brand.mist, brand.trailMint]}
          start={{ x: 0, y: 1 }}
          end={{ x: 1, y: 0 }}
          style={ringBox}
        >
          <View style={[innerBox, { backgroundColor: colors.background }]}>{children}</View>
        </LinearGradient>
      </Animated.View>
    );
  }
  return (
    <View style={[ringBox, { borderWidth: 1.5, borderColor: hasStory ? colors.border : "transparent", padding: 4 }]}>
      {children}
    </View>
  );
}

const ringBox = { padding: 3, borderRadius: AVATAR } as const;
const innerBox = { padding: 2.5, borderRadius: AVATAR } as const;

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    scroller: { marginHorizontal: -20, marginBottom: 18 },
    row: { paddingHorizontal: 20, gap: 14 },
    item: { width: AVATAR + 11, alignItems: "center" },
    name: {
      fontSize: 11,
      color: colors.secondaryText,
      marginTop: 5,
      textAlign: "center",
    },
    addBadge: {
      position: "absolute",
      right: 0,
      bottom: 0,
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: colors.accent,
      borderWidth: 2,
      borderColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
  });
}
