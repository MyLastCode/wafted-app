import { brand } from "../../constants/theme";

// wafted thermal palette, coolest → hottest:
// black → Mint Tint Dark → Trail Mint Deep → Trail Mint → Mist.
// The hero band is black in both app themes (white text on top).
export const THERMAL = {
  // Base wash, laid bottom-left (cool, behind the headline) to top-right
  // (warm, behind the trail graphic).
  base: [brand.black, brand.mintTintDark, brand.trailMintDeep] as const,
  // Top-right peak, behind the trail graphic: the hot spot, away from text.
  hot: brand.trailMint,
  // Hottest core. Kept at ≤ 60% opacity anywhere near text.
  hotCore: brand.mist,
  // Bottom-left peak, under the headline: a faint cool glow. The scrim in
  // TopoHero fades it to black before it reaches the text.
  warm: brand.mintTintDark,
};
