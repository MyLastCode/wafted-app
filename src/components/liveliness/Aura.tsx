import { BlurMask, Canvas, Circle, Rect } from "@shopify/react-native-skia";
import { memo } from "react";
import { View } from "react-native";
import { accordColor } from "../../constants/accords";
import { useTheme } from "../../context/ThemeContext";
import type { AuraProps } from "./AuraSizes";

export { AURA_SIZES } from "./AuraSizes";
export type { AuraProps } from "./AuraSizes";

// Where each family's blob sits, as fractions of the box, and how opaque
// it is: first family strongest. Fixed positions, so a fragrance always
// looks the same.
const BLOBS = [
  { x: 0.3, y: 0.34, r: 0.52, alpha: 0.6 },
  { x: 0.74, y: 0.5, r: 0.46, alpha: 0.5 },
  { x: 0.42, y: 0.86, r: 0.42, alpha: 0.38 },
];

// A soft blurred gradient made from a fragrance's top 2–3 accord families.
// Memoized: it only redraws when its families, size or theme change.
function AuraBase({
  families,
  width,
  height,
  borderRadius = 0,
  opacity = 1,
  surface,
  style,
}: AuraProps) {
  const { theme, colors } = useTheme();
  const big = Math.max(width, height);
  const blur = big * 0.2;
  const list = families.length > 0 ? families.slice(0, 3) : [];

  return (
    <View
      style={[{ width, height, borderRadius, overflow: "hidden", opacity }, style]}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <Canvas style={{ width, height }}>
        <Rect x={0} y={0} width={width} height={height} color={surface ?? colors.card} />
        {list.map((family, i) => {
          const b = BLOBS[i];
          return (
            <Circle
              key={`${family}-${i}`}
              cx={b.x * width}
              cy={b.y * height}
              r={b.r * big}
              color={accordColor(family, theme)}
              opacity={b.alpha}
            >
              <BlurMask blur={blur} style="normal" />
            </Circle>
          );
        })}
      </Canvas>
    </View>
  );
}

export const Aura = memo(AuraBase, (a, b) =>
  a.width === b.width &&
  a.height === b.height &&
  a.borderRadius === b.borderRadius &&
  a.opacity === b.opacity &&
  a.surface === b.surface &&
  a.families.join() === b.families.join(),
);
