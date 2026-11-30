// Tokens mirror the "Theme Light" / "Theme Dark" variable collections in Figma.

export type ThemeColors = {
  background: string;
  card: string;
  text: string;
  secondaryText: string;
  tertiaryText: string;
  border: string;
  divider: string;
  accent: string;
  accentBackground: string;
  accentText: string; // accent-coloured text (meets contrast on background)
  error: string;
  placeholder: string;
  placeholderText: string;
  inputBackground: string;
  onAccent: string; // text/icon color on top of `accent`
};

// v3 "Liveliness": quiet black/white/grey canvas with one mint accent.
// Colour beyond that comes from the fragrances (see constants/accords.ts).
export const lightColors: ThemeColors = {
  background: "#F2F4F3",
  card: "#FFFFFF",
  text: "#0B0B0C",
  secondaryText: "#3E4346",
  tertiaryText: "#7D8487",
  // Figma: #0B0B0C at low opacity.
  border: "rgba(11,11,12,0.14)",
  divider: "rgba(11,11,12,0.08)",
  accent: "#1FA874",
  accentBackground: "#CDEFE0",
  accentText: "#0A6B48",
  error: "#D63B3B",
  placeholder: "#E4E8E6",
  placeholderText: "#7D8487",
  inputBackground: "#FFFFFF",
  onAccent: "#0B0B0C",
};

export const darkColors: ThemeColors = {
  background: "#0B0B0C",
  card: "#1C1E20",
  text: "#FFFFFF",
  secondaryText: "#B3B8BA",
  tertiaryText: "#7A8083",
  // Figma: #FFFFFF at low opacity.
  border: "rgba(255,255,255,0.14)",
  divider: "rgba(255,255,255,0.08)",
  accent: "#2BC48A",
  accentBackground: "#0C2B20",
  accentText: "#2BC48A",
  error: "#FF6B6B",
  placeholder: "#26292B",
  placeholderText: "#8A9093",
  inputBackground: "#1C1E20",
  onAccent: "#0B0B0C",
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
