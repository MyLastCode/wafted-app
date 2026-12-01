import { useEffect, useId, useRef } from "react";
import { useReducedMotion } from "react-native-reanimated";
import { THERMAL, ThermalPalette } from "./thermal";
import { peakCenter, topoPath } from "./topoPath";

const LOOP_MS = 24000;

// Web doesn't load Skia, so the same contour paths and thermal glows are
// drawn as an inline SVG and updated each animation frame.
export function TopoBackground({
  width,
  height,
  intensity = 1,
  paused = false,
  palette = THERMAL,
  lines = true,
}: {
  width: number;
  height: number;
  intensity?: number;
  paused?: boolean;
  palette?: ThermalPalette;
  lines?: boolean;
}) {
  // Gradient ids are page-global: keep each instance's own.
  const id = useId().replace(/:/g, "");
  const reduceMotion = useReducedMotion();
  const minorRef = useRef<SVGPathElement>(null);
  const majorRef = useRef<SVGPathElement>(null);
  const hotRef = useRef<SVGGElement>(null);
  const warmRef = useRef<SVGGElement>(null);
  // Where the loop was when it paused, so it resumes without a jump.
  const elapsed = useRef(0);

  useEffect(() => {
    const draw = (t: number) => {
      minorRef.current?.setAttribute("d", topoPath(width, height, t, false));
      majorRef.current?.setAttribute("d", topoPath(width, height, t, true));
      const hot = peakCenter(0, width, height, t);
      const warm = peakCenter(1, width, height, t);
      const pulse = 1 + 0.1 * Math.sin(2 * t);
      hotRef.current?.setAttribute("transform", `translate(${hot.x} ${hot.y}) scale(${pulse})`);
      warmRef.current?.setAttribute("transform", `translate(${warm.x} ${warm.y})`);
    };
    const at = (ms: number) => ((ms % LOOP_MS) / LOOP_MS) * Math.PI * 2;
    draw(at(elapsed.current));
    // Reduce Motion: a static frame of the gradient.
    if (reduceMotion || paused) return;
    let frame = 0;
    const start = performance.now() - elapsed.current;
    const tick = (now: number) => {
      elapsed.current = now - start;
      draw(at(elapsed.current));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [width, height, reduceMotion, paused]);

  return (
    <svg width={width} height={height} style={{ display: "block", pointerEvents: "none" }} aria-hidden>
      <defs>
        <radialGradient id={`${id}-hot`}>
          <stop offset="0" stopColor={palette.hotCore} stopOpacity={0.55 * intensity} />
          <stop offset="0.3" stopColor={palette.hot} stopOpacity={0.55 * intensity} />
          <stop offset="1" stopColor={palette.hot} stopOpacity={0} />
        </radialGradient>
        <radialGradient id={`${id}-warm`}>
          <stop offset="0" stopColor={palette.warm} stopOpacity={0.6 * intensity} />
          <stop offset="1" stopColor={palette.warm} stopOpacity={0} />
        </radialGradient>
      </defs>
      <g ref={warmRef}>
        <circle r={width * 0.62} fill={`url(#${id}-warm)`} />
      </g>
      <g ref={hotRef}>
        <circle r={width * 0.56} fill={`url(#${id}-hot)`} />
      </g>
      {lines ? (
        <>
          <path ref={minorRef} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={1} />
          <path ref={majorRef} fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth={1.6} />
        </>
      ) : null}
    </svg>
  );
}
