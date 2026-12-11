import { Feather } from "@expo/vector-icons";
import { Image as ExpoImage } from "expo-image";
import { memo, useMemo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../ui/Text";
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
import { Glow } from "./Glow";

export type BottleFragrance = {
  id: string;
  name: string;
  brand: string;
  photoURL?: string | null;
  accords?: string[];
  notes?: string;
};

type Props =
  | {
      type: "grid";
      fragrance: BottleFragrance;
      size: number;
      // A second line under the name (Discover shows why it was picked).
      subtitle?: string | null;
      onPress?: () => void;
    }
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
          <BottleSilhouette liquidFamily={families[0]} scale={(height * 0.62) / 64} />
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
        backgroundColor: colors.placeholder,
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

// A standing bottle on the Shelf view, in a soft glow of its accord
// colours, with a small name + house caption under the glass (most bottles
// have no photo, so the caption is how you tell them apart). Pressing shows
// the "lifted" card; releasing lifts it a little before opening the detail
// screen.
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
  const glowColors = (families.length ? families : [null]).slice(0, 2).map((f) =>
    f ? accordColor(f, theme) : colors.placeholder,
  );
  const art = bottleArtFor(fragrance.brand, fragrance.name);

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
    <View style={{ width }}>
      <Pressable
        onPress={handlePress}
        style={{ width, height: bottleH, alignItems: "center", justifyContent: "flex-end" }}
        accessibilityRole="button"
        accessibilityLabel={`${fragrance.name}${fragrance.brand ? `, ${fragrance.brand}` : ""}`}
      >
        {({ pressed }) => (
          <>
            <View style={styles.glow}>
              <Glow colors={glowColors} width={width} />
            </View>
            {pressed ? (
              <View
                style={[
                  styles.lifted,
                  {
                    width: width * 0.66,
                    height: bottleH * 0.82,
                    backgroundColor: colors.placeholder,
                    borderColor: colors.text,
                  },
                ]}
              />
            ) : null}
            <Animated.View
              style={[
                styles.center,
                liftStyle,
                pressed && { transform: [{ scale: 0.72 }], marginBottom: bottleH * 0.06 },
              ]}
            >
              {fragrance.photoURL ? (
                <RemoteImage
                  uri={fragrance.photoURL}
                  style={{
                    width: width * 0.72,
                    height: bottleH * 0.86,
                    borderRadius: radii.md,
                    borderCurve: "continuous",
                  }}
                />
              ) : art ? (
                <ExpoImage
                  source={art}
                  style={{ width: width * 0.86, height: bottleH * 0.9 }}
                  contentFit="contain"
                />
              ) : (
                <BottleSilhouette liquidFamily={families[0]} scale={(bottleH * 0.86) / 64} />
              )}
            </Animated.View>
          </>
        )}
      </Pressable>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Text style={[styles.shelfName, { color: colors.text }]} numberOfLines={1}>
          {fragrance.name}
        </Text>
        {fragrance.brand ? (
          <Text style={[styles.shelfBrand, { color: colors.secondaryText }]} numberOfLines={1}>
            {fragrance.brand}
          </Text>
        ) : null}
      </View>
    </View>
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
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel={`${f.name}${f.brand ? `, ${f.brand}` : ""}`}
        >
          <Tile fragrance={f} width={SLOT_W} height={SLOT_H} radius={radii.lg} />
          <Text style={[styles.slotName, { color: colors.text }]} numberOfLines={1}>
            {f.name}
          </Text>
          {f.brand ? (
            <Text style={[styles.slotBrand, { color: colors.secondaryText }]} numberOfLines={1}>
              {f.brand}
            </Text>
          ) : null}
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
        accessibilityLabel={`${f.name}${f.brand ? `, ${f.brand}` : ""}${
          props.subtitle ? `. ${props.subtitle}` : ""
        }`}
      >
        <Tile fragrance={f} width={props.size} height={props.size} radius={radii.xl} />
        <Text style={[styles.gridName, { color: colors.text }]} numberOfLines={1}>
          {f.name}
        </Text>
        {f.brand ? (
          <Text style={[styles.gridBrand, { color: colors.secondaryText }]} numberOfLines={1}>
            {f.brand}
          </Text>
        ) : null}
        {props.subtitle ? (
          <Text style={[styles.gridSubtitle, { color: colors.accentText }]} numberOfLines={1}>
            {props.subtitle}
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
  gridName: { fontSize: 13, fontWeight: "600", marginTop: 6, textAlign: "center" },
  gridBrand: { fontSize: 12, marginTop: 1, textAlign: "center" },
  gridSubtitle: { fontSize: 11, fontWeight: "600", marginTop: 2, textAlign: "center" },
  slotName: { fontSize: 12, fontWeight: "600", marginTop: 6, textAlign: "center" },
  slotBrand: { fontSize: 11, textAlign: "center" },
  // Under the glass shelf (which sits at the bottle's base).
  shelfName: { fontSize: 11, fontWeight: "600", marginTop: 14, textAlign: "center" },
  shelfBrand: { fontSize: 10, textAlign: "center" },
  glow: { position: "absolute", bottom: -10, left: 0 },
  lifted: {
    position: "absolute",
    bottom: 0,
    borderRadius: radii.lg,
    borderCurve: "continuous",
    borderWidth: 1.5,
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
