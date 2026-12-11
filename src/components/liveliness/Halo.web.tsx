import { memo, useId } from "react";

// Web has no Skia: the same soft pool as a radial-gradient SVG.
function HaloBase({ size, color, opacity = 0.6 }: { size: number; color: string; opacity?: number }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} style={{ display: "block", pointerEvents: "none" }} aria-hidden>
      <defs>
        <radialGradient id={id}>
          <stop offset="0" stopColor={color} stopOpacity={opacity} />
          <stop offset="0.45" stopColor={color} stopOpacity={opacity * 0.7} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </radialGradient>
      </defs>
      <circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
    </svg>
  );
}

export const Halo = memo(HaloBase);
