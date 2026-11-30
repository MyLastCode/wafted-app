// Contour lines for the moving topographic header, as one SVG path string.
//
// Each "peak" is a set of nested wobbly rings. Every ring on a peak uses the
// same wobble shape scaled by its radius, so neighbouring lines never cross,
// just like a real contour map. `t` runs 0 → 2π and only whole multiples of
// it are used, so the loop is seamless. `major` picks every fourth ring (the
// brighter "index contours" on a real map); otherwise the rest are drawn.
//
// It's a worklet so the native header can rebuild it on the UI thread each
// frame; on web it's called as a plain function.

type Peak = { x: number; y: number; reach: number; rings: number; seed: number };

// Positions are fractions of the box; reach is a fraction of its width.
const PEAKS: Peak[] = [
  { x: 0.86, y: 0.18, reach: 0.78, rings: 13, seed: 0.4 },
  { x: 0.08, y: 0.96, reach: 0.62, rings: 10, seed: 2.1 },
];

const STEPS = 72;

// Defined before topoPath: worklets compile to constants, so they aren't hoisted.
// Where a peak sits at time `t`, so the thermal glow can follow its rings.
export function peakCenter(index: number, width: number, height: number, t: number) {
  "worklet";
  const peak = PEAKS[index];
  return {
    x: peak.x * width,
    y: peak.y * height + Math.sin(t + peak.seed) * height * 0.03,
  };
}

export function topoPath(width: number, height: number, t: number, major: boolean): string {
  "worklet";
  let d = "";
  for (let p = 0; p < PEAKS.length; p++) {
    const peak = PEAKS[p];
    // Each peak drifts a little so the whole map seems to slide.
    const { x: cx, y: cy } = peakCenter(p, width, height, t);
    const maxR = peak.reach * width;
    for (let k = 1; k <= peak.rings; k++) {
      if ((k % 4 === 0) !== major) continue;
      const r = (maxR * k) / peak.rings;
      // A small per-ring phase so the rings don't look stamped out.
      const twist = k * 0.12;
      for (let i = 0; i <= STEPS; i++) {
        const a = (i / STEPS) * Math.PI * 2;
        const wobble =
          1 +
          0.09 * Math.sin(3 * a + peak.seed + t + twist) +
          0.05 * Math.sin(5 * a + peak.seed * 2 - t) +
          0.035 * Math.sin(2 * a - peak.seed + 2 * t);
        const x = cx + Math.cos(a) * r * wobble;
        // Squash vertically so the rings read as terrain, not targets.
        const y = cy + Math.sin(a) * r * wobble * 0.72;
        d += `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)} `;
      }
      d += "Z ";
    }
  }
  return d;
}

