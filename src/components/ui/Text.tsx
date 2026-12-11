import { ComponentProps, createContext, useContext } from "react";
import {
  Text as RNText,
  TextInput as RNTextInput,
  StyleSheet,
  TextProps,
  TextStyle,
} from "react-native";
import Animated from "react-native-reanimated";
import { fonts, familyForWeight, headlineTracking } from "../../constants/fonts";

// Drop-in replacements for React Native's Text and TextInput that render in
// Outfit. Screens keep writing `fontWeight: "700"` etc; this picks the
// matching Outfit file (see familyForWeight) and drops the weight so nothing
// gets synthesised. Large SemiBold text also gets the headline tracking.

// Nested <Text> inherits its parent's font, so only override it there when
// the child asks for a different weight.
const InsideText = createContext(false);

function outfit(style: TextProps["style"], nested: boolean) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const { fontFamily, fontWeight, fontSize, letterSpacing } = flat;

  // Someone picked a font on purpose (an Outfit face, or an icon font).
  if (fontFamily) {
    if (fontWeight === undefined || !fontFamily.startsWith("Outfit")) return style;
    return [style, { fontWeight: "normal" as const }];
  }
  if (nested && fontWeight === undefined) return style;

  const family = familyForWeight(fontWeight);
  const headline =
    family === fonts.semiBold &&
    letterSpacing === undefined &&
    typeof fontSize === "number" &&
    fontSize >= 22;
  const extra: TextStyle = {
    fontFamily: family,
    fontWeight: "normal",
    ...(headline ? { letterSpacing: headlineTracking(fontSize) } : null),
  };
  return [style, extra];
}

export function Text({ style, ...props }: TextProps) {
  const nested = useContext(InsideText);
  const text = <RNText {...props} style={outfit(style, nested)} />;
  return nested ? text : <InsideText.Provider value>{text}</InsideText.Provider>;
}

export function TextInput({ style, ...props }: ComponentProps<typeof RNTextInput>) {
  return <RNTextInput {...props} style={outfit(style, false)} />;
}

// For Reanimated-driven text (counters, rotating phrases).
export const AnimatedText = Animated.createAnimatedComponent(Text);
