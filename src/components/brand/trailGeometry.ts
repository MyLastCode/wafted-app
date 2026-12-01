// The wafted trail mark: three rising scent trails on a 64×64 grid.
export const TRAIL_PATHS = [
  "M14 46c6-6 6-12 0-18s-6-12 0-18",
  "M32 54c6-6 6-12 0-18s-6-12 0-18",
  "M50 46c6-6 6-12 0-18s-6-12 0-18",
] as const;

export const TRAIL_PATH = TRAIL_PATHS.join(" ");

// Minimum mark size from the brand board.
export const MIN_MARK_SIZE = 20;

// Stroke in grid units. Small marks get heavier trails so they don't
// disappear: 5.5 at 24–28 pt, easing back to the master 4 at 64 pt.
export function trailStroke(size: number) {
  if (size >= 64) return 4;
  if (size <= 28) return 5.5;
  return 5.5 - ((size - 28) / (64 - 28)) * 1.5;
}
