import { StyleProp, ViewStyle } from "react-native";
import { AccordFamily } from "../../constants/accords";

// Shared by Aura.tsx (Skia) and Aura.web.tsx (gradient fallback).
export const AURA_SIZES = {
  sm: { width: 48, height: 48 },
  md: { width: 112, height: 112 },
  lg: { width: 240, height: 240 },
  full: { width: 393, height: 320 },
} as const;

export type AuraProps = {
  families: AccordFamily[];
  width: number;
  height: number;
  // 0 for a full-bleed header; width / 2 for an orb.
  borderRadius?: number;
  // Lower this when text sits on top (keeps body text AA readable).
  opacity?: number;
  // Fill behind the blobs; defaults to the card colour.
  surface?: string;
  style?: StyleProp<ViewStyle>;
};
