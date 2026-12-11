import { Canvas, Group, Path, Skia } from "@shopify/react-native-skia";
import { Component, ReactNode, useMemo } from "react";
import { View } from "react-native";
import { brand } from "../../constants/theme";
import { MIN_MARK_SIZE, TRAIL_PATH, trailStroke } from "./trailGeometry";

type Props = { size: number; color?: string; strokeWidth?: number; opacity?: number };

function Mark({ size, color = brand.trailMint, strokeWidth, opacity = 1 }: Props) {
  const s = Math.max(size, MIN_MARK_SIZE);
  const path = useMemo(() => Skia.Path.MakeFromSVGString(TRAIL_PATH) ?? Skia.Path.Make(), []);
  return (
    <Canvas style={{ width: s, height: s, opacity }} pointerEvents="none">
      <Group transform={[{ scale: s / 64 }]}>
        <Path
          path={path}
          style="stroke"
          strokeWidth={strokeWidth ?? trailStroke(s)}
          strokeCap="round"
          color={color}
        />
      </Group>
    </Canvas>
  );
}

// If this build doesn't have Skia's native code yet, keep the space rather
// than taking the screen down with it.
class SkipOnError extends Component<{ children: ReactNode; size: number }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    const { size, children } = this.props;
    return this.state.failed ? <View style={{ width: size, height: size }} /> : children;
  }
}

export function TrailMark(props: Props) {
  return (
    <SkipOnError size={props.size}>
      <Mark {...props} />
    </SkipOnError>
  );
}
