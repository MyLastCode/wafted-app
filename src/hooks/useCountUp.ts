import { useEffect, useState } from "react";

// Counts from `from` to `to` on the JS thread (a few dozen re-renders),
// easing out so the last numbers tick slower, like a counter settling.
// With `run` false it just shows `to` (Reduce Motion).
export function useCountUp(from: number, to: number, run: boolean, delayMs = 0, durationMs = 700) {
  const [value, setValue] = useState(run ? from : to);
  useEffect(() => {
    if (!run) return;
    let frame = 0;
    let startAt = 0;
    const startTimer = setTimeout(() => {
      const tick = (now: number) => {
        if (!startAt) startAt = now;
        const p = Math.min(1, (now - startAt) / durationMs);
        const eased = 1 - Math.pow(1 - p, 3);
        setValue(Math.round(from + (to - from) * eased));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }, delayMs);
    return () => {
      clearTimeout(startTimer);
      cancelAnimationFrame(frame);
    };
  }, [from, to, run, delayMs, durationMs]);
  return run ? value : to;
}
