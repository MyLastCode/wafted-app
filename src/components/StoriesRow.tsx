import { Ionicons } from "@expo/vector-icons";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "./ui/Text";
import { ThemeColors } from "../constants/theme";
import { hasUnseen, StoryGroup } from "../lib/stories";
import Avatar from "./ui/Avatar";

const AVATAR = 60;

// The row of story bubbles at the top of the Feed. An accent-colored ring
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

      {others.map((group) => (
        <Pressable
          key={group.userId}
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
        </Pressable>
      ))}
    </ScrollView>
  );
}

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
  return (
    <View
      style={{
        padding: 3,
        borderRadius: AVATAR,
        borderWidth: 2.5,
        borderColor: active
          ? colors.accent
          : hasStory
            ? colors.border
            : "transparent",
      }}
    >
      {children}
    </View>
  );
}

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
