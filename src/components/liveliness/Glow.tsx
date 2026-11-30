import { BlurMask, Canvas, Oval } from "@shopify/react-native-skia";
import { memo } from "react";
import { View } from "react-native";

// The soft coloured pool a shelf bottle stands in: its top two accord
// colours, blurred. Skia on iOS/Android (Glow.web.tsx is the fallback).
function GlowBase({ colors, width, height = 22 }: { colors: string[]; width: number; height?: number }) {
  const [a, b = a] = colors;
  const blur = height * 0.32;
  return (
    <View pointerEvents="none" style={{ width, height }}>
      <Canvas style={{ width, height }}>
        <Oval x={width * 0.08} y={height * 0.3} width={width * 0.52} height={height * 0.45} color={a} opacity={0.75}>
          <BlurMask blur={blur} style="normal" />
        </Oval>
        <Oval x={width * 0.4} y={height * 0.3} width={width * 0.52} height={height * 0.45} color={b} opacity={0.65}>
          <BlurMask blur={blur} style="normal" />
        </Oval>
      </Canvas>
    </View>
  );
}

export const Glow = memo(GlowBase);
