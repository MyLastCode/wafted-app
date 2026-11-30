import { Feather } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { accordColor } from "../../constants/accords";
import { motion } from "../../constants/motion";
import { radii } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { auraFamilies } from "../../lib/accordProfile";
import { bottleArtFor } from "../../lib/bottleArt";
import { PressableScale } from "../PressableScale";
import RemoteImage from "../RemoteImage";
import { Aura } from "./Aura";
import { BottleSilhouette } from "./BottleSilhouette";

export type BottleFragrance = {
  id: string;
  name: string;
  brand: string;
  photoURL?: string | null;
  accords?: string[];
  notes?: string;
};

type Props =
  | { type: "grid"; fragrance: BottleFragrance; size: number; onPress?: () => void }
  | { type: "shelf"; fragrance: BottleFragrance; width: number; onPress?: () => void }
  | { type: "signature-slot"; fragrance: BottleFragrance; onPress?: () => void }
  | { type: "empty"; width?: number; height?: number; label?: string; onPress?: () => void };

const SLOT_W = 76;
const SLOT_H = 96;

function useFamilies(f: BottleFragrance) {
  return useMemo(
    () => auraFamilies({ accords: f.accords, notes: f.notes }),
    [f.accords, f.notes],
  );
}

// What sits inside a tile when there's no photo: the hand-drawn bottle if
// we have one, otherwise the generic silhouette tinted with the top accord,
// both over the fragrance's aura.
function NoPhotoArt({
  fragrance,
  width,
  height,
  radius,
}: {
  fragrance: BottleFragrance;
  width: number;
  height: number;
  radius: number;
}) {
  const families = useFamilies(fragrance);
  const art = bottleArtFor(fragrance.brand, fragrance.name);
  return (
    <View style={{ width, height, borderRadius: radius, overflow: "hidden" }}>
      <Aura families={families} width={width} height={height} />
      <View style={[StyleSheet.absoluteFill, styles.center]}>
        {art ? (
          <ExpoImage
            source={art}
            style={{ width: width * 0.78, height: height * 0.78 }}
            contentFit="contain"
          />
        ) : (
          <BottleSilhouette liquidFamily={families[0]} scale={(height * 0.5) / 64} />
        )}
      </View>
    </View>
  );
}

function Tile({
  fragrance,
  width,
  height,
  radius,
}: {
  fragrance: BottleFragrance;
  width: number;
  height: number;
  radius: number;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        borderCurve: "continuous",
        overflow: "hidden",
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
      }}
    >
      {fragrance.photoURL ? (
        <RemoteImage uri={fragrance.photoURL} style={{ width, height }} />
      ) : (
        <NoPhotoArt fragrance={fragrance} width={width} height={height} radius={radius} />
      )}
    </View>
  );
}

// A standing bottle on the Shelf view, with a glow of its aura underneath.
// Tapping lifts it a little before opening the detail screen.
function ShelfBottle({
  fragrance,
  width,
  onPress,
}: {
  fragrance: BottleFragrance;
  width: number;
  onPress?: () => void;
}) {
  const { theme, colors } = useTheme();
  const families = useFamilies(fragrance);
  const reduceMotion = useReducedMotion();
  const lift = useSharedValue(0);
  const liftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: lift.get() }],
  }));
  const bottleH = width * 1.15;
  const glow = families[0] ? accordColor(families[0], theme) : colors.placeholder;

  const handlePress = () => {
    if (!onPress) return;
    if (reduceMotion) {
      onPress();
      return;
    }
    lift.set(
      withSpring(-6, motion.spring.soft, (done) => {
        if (done) scheduleOnRN(onPress);
        lift.set(withTiming(0, motion.base));
      }),
    );
  };

  return (
    <Pressable
      onPress={handlePress}
      style={{ width, alignItems: "center" }}
      accessibilityRole="button"
      accessibilityLabel={`${fragrance.name}${fragrance.brand ? `, ${fragrance.brand}` : ""}`}
    >
      <View style={{ height: bottleH, width, justifyContent: "flex-end", alignItems: "center" }}>
        {/* Aura glow ellipse the bottle stands in. */}
        <View
          style={[
            styles.glow,
            { width: width * 0.9, backgroundColor: glow, opacity: theme === "dark" ? 0.45 : 0.55 },
          ]}
        />
        <Animated.View style={[styles.center, liftStyle]}>
          {fragrance.photoURL ? (
            <RemoteImage
              uri={fragrance.photoURL}
              style={{
                width: width * 0.78,
                height: bottleH * 0.86,
                borderRadius: radii.md,
                borderCurve: "continuous",
              }}
            />
          ) : bottleArtFor(fragrance.brand, fragrance.name) ? (
            <ExpoImage
              source={bottleArtFor(fragrance.brand, fragrance.name)!}
              style={{ width: width * 0.86, height: bottleH * 0.9 }}
              contentFit="contain"
            />
          ) : (
            <BottleSilhouette liquidFamily={families[0]} scale={(bottleH * 0.82) / 64} />
          )}
        </Animated.View>
      </View>
      <Text style={[styles.shelfName, { color: colors.secondaryText }]} numberOfLines={1}>
        {fragrance.name}
      </Text>
    </Pressable>
  );
}

function BottleCardBase(props: Props) {
  const { colors } = useTheme();

  if (props.type === "empty") {
    const w = props.width ?? SLOT_W;
    const h = props.height ?? SLOT_H;
    return (
      <Pressable
        onPress={props.onPress}
        disabled={!props.onPress}
        accessibilityRole="button"
        accessibilityLabel={props.label ?? "Add"}
        style={({ pressed }) => [{ width: w, alignItems: "center", opacity: pressed ? 0.6 : 1 }]}
      >
        <View
          style={[
            styles.empty,
            { width: w, height: h, borderColor: colors.border },
          ]}
        >
          <Feather name="plus" size={20} color={colors.tertiaryText} />
          <Text style={[styles.emptyText, { color: colors.tertiaryText }]}>Add</Text>
        </View>
      </Pressable>
    );
  }

  const f = props.fragrance;

  if (props.type === "shelf") {
    return <ShelfBottle fragrance={f} width={props.width} onPress={props.onPress} />;
  }

  if (props.type === "signature-slot") {
    return (
      <PressableScale onPress={props.onPress} scaleTo={0.96} style={{ width: SLOT_W }}>
        <View accessible accessibilityRole="button" accessibilityLabel={f.name}>
          <Tile fragrance={f} width={SLOT_W} height={SLOT_H} radius={radii.lg} />
          <Text style={[styles.slotName, { color: colors.text }]} numberOfLines={1}>
            {f.name}
          </Text>
        </View>
      </PressableScale>
    );
  }

  // grid
  return (
    <PressableScale onPress={props.onPress} scaleTo={0.96} style={{ width: props.size }}>
      <View
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${f.name}${f.brand ? `, ${f.brand}` : ""}`}
      >
        <Tile fragrance={f} width={props.size} height={props.size} radius={radii.lg} />
        <Text style={[styles.gridName, { color: colors.text }]} numberOfLines={1}>
          {f.name}
        </Text>
        {f.brand ? (
          <Text style={[styles.gridHouse, { color: colors.tertiaryText }]} numberOfLines={1}>
            {f.brand}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  );
}

export const BottleCard = memo(BottleCardBase);

export const SIGNATURE_SLOT = { width: SLOT_W, height: SLOT_H };

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center" },
  gridName: { fontSize: 12, fontWeight: "600", marginTop: 6 },
  gridHouse: { fontSize: 11, marginTop: 1 },
  slotName: { fontSize: 11, fontWeight: "500", marginTop: 6, textAlign: "center" },
  shelfName: { fontSize: 11, marginTop: 8, textAlign: "center", maxWidth: "100%" },
  glow: {
    position: "absolute",
    bottom: -4,
    height: 14,
    borderRadius: 999,
    transform: [{ scaleY: 0.8 }],
  },
  empty: {
    borderRadius: radii.lg,
    borderCurve: "continuous",
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  emptyText: { fontSize: 12, fontWeight: "500" },
});
