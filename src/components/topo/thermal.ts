import { darkColors, lightColors } from "../../constants/theme";

// The header is always dark (white text on top), in both app themes, so the
// "thermal" palette is built from the mint tokens: near-black → deep mint as
// the cool base, and the bright accent as the heat that glows on the peaks.
export const THERMAL = {
  base: [darkColors.background, darkColors.accentBackground, lightColors.accentText] as const,
  // Top-right peak: the hot spot, kept away from the text.
  hot: darkColors.accent,
  hotCore: lightColors.accentBackground,
  // Bottom-left peak, under the headline: a cooler glow so white text keeps
  // its contrast.
  warm: lightColors.accentText,
};
