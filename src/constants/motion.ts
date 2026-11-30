import { Easing } from "react-native-reanimated";

// v3 motion tokens. Full "juice" (bouncy springs, particles, haptics, sound)
// is only for the reward moments: Add to Collection, Spritz, Milestone
// unlock and Year in Scent. Everything else stays quiet.
export const motion = {
  // Press states.
  quick: { duration: 120, easing: Easing.out(Easing.quad) },
  // Screen fades, toggles, cross-fades, Grid/Shelf.
  base: { duration: 220, easing: Easing.inOut(Easing.quad) },
  // Under Reduce Motion, springs and flights become this fade.
  reducedFade: { duration: 180, easing: Easing.inOut(Easing.quad) },
  spring: {
    // Cards settling, sheets, selections, toast, tray, shelf lift.
    soft: { damping: 18, stiffness: 180, mass: 1 },
    // Reward moments only.
    bouncy: { damping: 10, stiffness: 220, mass: 1 },
  },
  // Per-item delay for list entrances.
  stagger: 40,
} as const;
