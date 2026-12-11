import { brand } from "../../constants/theme";
import { MIN_MARK_SIZE, TRAIL_PATHS, trailStroke } from "./trailGeometry";

type Props = { size: number; color?: string; strokeWidth?: number; opacity?: number };

// Web doesn't load Skia, so the mark is an inline SVG.
export function TrailMark({ size, color = brand.trailMint, strokeWidth, opacity = 1 }: Props) {
  const s = Math.max(size, MIN_MARK_SIZE);
  return (
    <svg
      width={s}
      height={s}
      viewBox="0 0 64 64"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth ?? trailStroke(s)}
      strokeLinecap="round"
      style={{ display: "block", opacity, pointerEvents: "none", flexShrink: 0 }}
      aria-hidden
    >
      {TRAIL_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
