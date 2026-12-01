import { BlurMask, Canvas, Circle, Group, Path, Skia } from "@shopify/react-native-skia";
import { Component, ReactNode, useEffect } from "react";
import {
  cancelAnimation,
  Easing,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { THERMAL, ThermalPalette } from "./thermal";
import { peakCenter, topoPath } from "./topoPath";

// One full loop of the contour drift. Slow on purpose: it should feel like
// breathing, not like something to watch.
const LOOP_MS = 24000;

type Props = {
  width: number;
  height: number;
  // 0–1: scales the thermal glows (Sign Up uses a calmer hero).
  intensity?: number;
  // Stop the loop while the screen isn't focused.
  paused?: boolean;
  // Glow colours; defaults to the auth hero's.
  palette?: ThermalPalette;
  // false = glows only (a soft, blurred ambient background).
  lines?: boolean;
};

function TopoLines({
  width,
  height,
  intensity = 1,
  paused = false,
  palette = THERMAL,
  lines = true,
}: Props) {
  const reduceMotion = useReducedMotion();
  const t = useSharedValue(0);

  useEffect(() => {
    // Reduce Motion: a static frame of the gradient.
    if (reduceMotion || paused) return;
    // Resume from wherever it stopped; one loop is 2π.
    const from = t.get() % (Math.PI * 2);
    t.set(from);
    t.set(
      withRepeat(
        withTiming(from + Math.PI * 2, {
          duration: LOOP_MS,
          easing: Easing.linear,
        }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(t);
  }, [reduceMotion, paused, t]);

  const minor = useDerivedValue(
    () => Skia.Path.MakeFromSVGString(topoPath(width, height, t.get(), false)) ?? Skia.Path.Make(),
  );
  const major = useDerivedValue(
    () => Skia.Path.MakeFromSVGString(topoPath(width, height, t.get(), true)) ?? Skia.Path.Make(),
  );

  // Thermal glows ride on the peaks: hot on the top-right one, cooler on
  // the one under the headline.
  const hotX = useDerivedValue(() => peakCenter(0, width, height, t.get()).x);
  const hotY = useDerivedValue(() => peakCenter(0, width, height, t.get()).y);
  const warmX = useDerivedValue(() => peakCenter(1, width, height, t.get()).x);
  const warmY = useDerivedValue(() => peakCenter(1, width, height, t.get()).y);
  // The hot spot pulses gently, like heat.
  const hotR = useDerivedValue(() => width * (0.42 + 0.04 * Math.sin(2 * t.get())));

  return (
    <Canvas style={{ width, height }} pointerEvents="none">
      <Group>
        <BlurMask blur={width * 0.14} style="normal" />
        <Circle cx={warmX} cy={warmY} r={width * 0.5} color={palette.warm} opacity={0.6 * intensity} />
        <Circle cx={hotX} cy={hotY} r={hotR} color={palette.hot} opacity={0.6 * intensity} />
        <Circle
          cx={hotX}
          cy={hotY}
          r={width * 0.14}
          color={palette.hotCore}
          opacity={0.45 * intensity}
        />
      </Group>
      {lines ? (
        <>
          <Path path={minor} style="stroke" strokeWidth={1} color="rgba(255,255,255,0.16)" />
          <Path path={major} style="stroke" strokeWidth={1.6} color="rgba(255,255,255,0.34)" />
        </>
      ) : null}
    </Canvas>
  );
}

// If this build doesn't have Skia's native code yet, show nothing rather
// than taking the sign-in screen down with it.
class SkipOnError extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function TopoBackground(props: Props) {
  return (
    <SkipOnError>
      <TopoLines {...props} />
    </SkipOnError>
  );
}
