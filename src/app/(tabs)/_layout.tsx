import { Feather } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NewPostButton } from "../../components/NewPostButton";
import { SettingsButton } from "../../components/SettingsButton";
import { useTheme } from "../../context/ThemeContext";

// Expo Router reads the starting tab from this export. The <Tabs> component
// itself has no `initialRouteName` prop, which is what TypeScript was
// complaining about.
export const unstable_settings = {
  initialRouteName: "feed",
};

// Active tab: the icon sits in a mint pill (dark icon on mint).
function TabIcon({
  name,
  color,
  focused,
}: {
  name: keyof typeof Feather.glyphMap;
  color: string;
  focused: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width: 60,
        height: 32,
        borderRadius: 16,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: focused ? colors.accent : "transparent",
      }}
    >
      <Feather name={name} size={22} color={focused ? colors.onAccent : color} />
    </View>
  );
}

export default function TabsLayout() {
  const { colors, theme } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        lazy: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: "800", fontSize: 20 },
        headerShadowVisible: false,
        headerRight: () => <SettingsButton />,
        sceneStyle: { backgroundColor: colors.background },
        // v3: rounded bar; the active tab gets a mint pill and a bold label.
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopWidth: 0,
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          // Room for the 32 pt pill plus the label.
          height: 66 + insets.bottom,
          paddingTop: 8,
          shadowColor: "#000",
          shadowOpacity: theme === "dark" ? 0 : 0.06,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -2 },
          elevation: 8,
        },
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600", marginTop: 4 },
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.tertiaryText,
      }}
    >
      <Tabs.Screen
        name="discover"
        options={{
          title: "Discover",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="compass" color={color as string} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="feed"
        options={{
          title: "Feed",
          // New Post sits on the right with Settings; the left side of a
          // header is where people expect a back button.
          headerRight: () => (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
              <NewPostButton />
              <SettingsButton />
            </View>
          ),
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="home" color={color as string} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: "My Collection",
          tabBarLabel: "Collection",
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="grid" color={color as string} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
