// Tokens mirror the `wafted/*` colour styles in Figma (Brand — wafted board).

// Raw brand palette. Screens should use the semantic `ThemeColors` below;
// reach for these only where a surface is the same in both themes (the
// black auth hero, the splash, the story viewer).
export const brand = {
  trailMint: "#2F9E7A", // logo, primary buttons, large text, active tab
  mist: "#7FD6B5", // small accent text on dark, focus rings, hottest gradient stop
  trailMintDeep: "#23775C", // small accent text on light
  graphite: "#2A2D31", // cards, inputs, surfaces (dark)
  graphiteRaised: "#33373C", // raised / pressed surfaces (dark)
  black: "#000000",
  white: "#FFFFFF",
  onMint: "#111214", // text and icons on Trail Mint fills
  textMuted: "#C9CED3", // secondary text on dark
  mintTintDark: "#0F241D",
  mintTintLight: "#D5EFE5",
  lightInput: "#F2F4F3",
  error: "#FF6B6B",
} as const;

export type ThemeColors = {
  background: string;
  card: string;
  // Raised or pressed surface, one step above `card`.
  cardRaised: string;
  text: string;
  secondaryText: string;
  tertiaryText: string;
  border: string;
  divider: string;
  accent: string;
  accentBackground: string;
  accentText: string; // small accent text (meets 4.5:1 on background)
  focus: string; // focused input border
  error: string;
  placeholder: string;
  placeholderText: string;
  inputBackground: string;
  inputBorder: string;
  inputPlaceholder: string;
  onAccent: string; // text/icon color on top of `accent`
};

// Quiet black/white/grey canvas with one mint accent. Colour beyond that
// comes from the fragrances (see constants/accords.ts).
// Never put white text on Trail Mint (use onAccent), and never use Trail Mint
// for small text on white (use accentText = Trail Mint Deep).
export const lightColors: ThemeColors = {
  background: brand.white,
  card: brand.lightInput,
  cardRaised: "#E6EAE8",
  text: brand.onMint,
  secondaryText: "#3E4346",
  tertiaryText: "#6B7275",
  border: "rgba(17,18,20,0.14)",
  divider: "rgba(17,18,20,0.08)",
  accent: brand.trailMint,
  accentBackground: brand.mintTintLight,
  accentText: brand.trailMintDeep,
  focus: brand.trailMintDeep,
  error: "#D63B3B",
  placeholder: "#E4E8E6",
  placeholderText: "#6B7275",
  inputBackground: brand.lightInput,
  inputBorder: "rgba(17,18,20,0.10)",
  inputPlaceholder: "#6B7275",
  onAccent: brand.onMint,
};

export const darkColors: ThemeColors = {
  background: brand.black,
  card: brand.graphite,
  cardRaised: brand.graphiteRaised,
  text: brand.white,
  secondaryText: brand.textMuted,
  tertiaryText: "#8E959A",
  border: "rgba(255,255,255,0.12)",
  divider: "rgba(255,255,255,0.08)",
  accent: brand.trailMint,
  accentBackground: brand.mintTintDark,
  accentText: brand.mist,
  focus: brand.mist,
  error: brand.error,
  placeholder: brand.graphiteRaised,
  placeholderText: "#8E959A",
  inputBackground: brand.graphite,
  inputBorder: "rgba(255,255,255,0.12)",
  inputPlaceholder: brand.textMuted,
  onAccent: brand.onMint,
};

export const radii = { sm: 8, md: 10, lg: 12, xl: 16, pill: 28 } as const;

// Fallback gradients for fragrances/avatars with no photo.
export const gradients = [
  ["#10243F", "#6FA8DC"],
  ["#5A2A14", "#E8A15C"],
  ["#6B1F3A", "#F2A7B8"],
  ["#1E120C", "#8A5A3B"],
  ["#1F4A3A", "#B7D8B0"],
  ["#2E1F4D", "#C3A6E6"],
] as const;

// Same seed -> same gradient, so a given user/fragrance always looks the same.
export function gradientFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return gradients[Math.abs(hash) % gradients.length];
}
