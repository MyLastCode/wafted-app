import { darkColors, lightColors } from "./theme";

// The v3 accord palette (Figma "Liveliness Light" / "Liveliness Dark").
// Only for fragrance visuals: auras, accord bars, bottle liquid, diary dots,
// the scent wheel. Never for buttons, tabs or other chrome.

export type AccordFamily =
  | "citrus"
  | "fresh-aquatic"
  | "green-aromatic"
  | "floral"
  | "fruity"
  | "woody"
  | "amber-oriental"
  | "spicy"
  | "gourmand-sweet"
  | "leather-smoky"
  | "powdery-musky";

type Scheme = "light" | "dark";

export const ACCORD_FAMILIES: {
  key: AccordFamily;
  label: string;
  // One word, for tight spots (accord bars, wheel legend).
  short: string;
  light: string;
  dark: string;
}[] = [
  { key: "citrus", label: "Citrus", short: "Citrus", light: "#E9C46A", dark: "#C9A54A" },
  { key: "fresh-aquatic", label: "Fresh / Aquatic", short: "Fresh", light: "#8EC5D6", dark: "#5E9DB0" },
  { key: "green-aromatic", label: "Green / Aromatic", short: "Green", light: "#9BBF8A", dark: "#6F9A5E" },
  { key: "floral", label: "Floral", short: "Floral", light: "#E4A9B8", dark: "#B97D8D" },
  { key: "fruity", label: "Fruity", short: "Fruity", light: "#F0A07A", dark: "#C77A57" },
  { key: "woody", label: "Woody", short: "Woody", light: "#A98467", dark: "#7E604A" },
  { key: "amber-oriental", label: "Amber / Oriental", short: "Amber", light: "#D08C4F", dark: "#A86A33" },
  { key: "spicy", label: "Spicy", short: "Spicy", light: "#C45C4A", dark: "#9C4536" },
  { key: "gourmand-sweet", label: "Gourmand / Sweet", short: "Sweet", light: "#C9A27E", dark: "#9E7B5A" },
  { key: "leather-smoky", label: "Leather / Smoky", short: "Leather", light: "#6E5A4E", dark: "#8A7366" },
  { key: "powdery-musky", label: "Powdery / Musky", short: "Musky", light: "#CFC3D6", dark: "#9F92A8" },
];

const BY_KEY = new Map(ACCORD_FAMILIES.map((f) => [f.key, f]));

export function accordColor(family: AccordFamily, scheme: Scheme): string {
  const f = BY_KEY.get(family);
  if (!f) return scheme === "dark" ? darkColors.placeholder : lightColors.placeholder;
  return scheme === "dark" ? f.dark : f.light;
}

export function accordLabel(family: AccordFamily, length: "full" | "short" = "full"): string {
  const f = BY_KEY.get(family);
  if (!f) return family;
  return length === "short" ? f.short : f.label;
}
