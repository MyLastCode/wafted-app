import {
  Outfit_300Light,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
} from "@expo-google-fonts/outfit";

// wafted type: Outfit everywhere. Each weight is its own font file, so pick
// the family by weight rather than setting `fontWeight` (Android and web
// would otherwise synthesise a fake bold). `components/ui/Text` does this
// mapping for you; use these names directly only outside it (navigation
// header/tab styles, Skia, etc).
export const fonts = {
  light: "Outfit_300Light", // logo wordmark only
  regular: "Outfit_400Regular",
  medium: "Outfit_500Medium",
  semiBold: "Outfit_600SemiBold",
};

// Passed to useFonts() in the root layout.
export const fontAssets = {
  Outfit_300Light,
  Outfit_400Regular,
  Outfit_500Medium,
  Outfit_600SemiBold,
};

// Type scale from the brand board.
export const typeScale = { display: 56, title: 34, heading: 22, subhead: 18, body: 14 } as const;

// Old Inter weights map onto Outfit like this (brand board):
// Extra Bold / Bold → SemiBold 600, Semi Bold / Medium → Medium 500,
// Regular → Regular 400.
export function familyForWeight(weight: string | number | undefined): string {
  if (weight === "bold") return fonts.semiBold;
  const n = Number(weight);
  if (!Number.isFinite(n)) return fonts.regular;
  if (n >= 700) return fonts.semiBold;
  if (n >= 500) return fonts.medium;
  if (n <= 300) return fonts.light;
  return fonts.regular;
}

// Headlines get slight negative tracking: −2% of the font size.
export function headlineTracking(fontSize: number) {
  return -0.02 * fontSize;
}
