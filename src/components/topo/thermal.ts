import { brand } from "../../constants/theme";

// wafted thermal palette, coolest → hottest:
// black → Mint Tint Dark → Trail Mint Deep → Trail Mint → Mist.
// The hero band is black in both app themes (white text on top).
export type ThermalPalette = { hot: string; hotCore: string; warm: string };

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

// Full-screen ambient versions (Welcome Back): no headline sits on a peak,
// so the cool corner can glow too.
export const THERMAL_AMBIENT: Record<"dark" | "light", ThermalPalette> = {
  dark: { hot: brand.trailMint, hotCore: brand.mist, warm: brand.trailMintDeep },
  // On white: pale mint heat, dark text stays well above 4.5:1.
  light: { hot: brand.mist, hotCore: brand.mintTintLight, warm: brand.mintTintLight },
};
