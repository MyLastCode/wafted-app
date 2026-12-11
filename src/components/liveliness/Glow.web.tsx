import { memo } from "react";
import { View } from "react-native";

// Web fallback for Glow.tsx: a plain soft ellipse (no Skia on web).
function GlowBase({ colors, width, height = 22 }: { colors: string[]; width: number; height?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        width,
        height,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <View
        style={{
          width: width * 0.85,
          height: height * 0.45,
          borderRadius: 999,
          backgroundColor: colors[0],
          opacity: 0.45,
        }}
      />
    </View>
  );
}

export const Glow = memo(GlowBase);
