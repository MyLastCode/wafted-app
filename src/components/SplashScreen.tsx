import { StyleSheet } from "react-native";
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated";
import { fonts } from "../constants/fonts";
import { brand } from "../constants/theme";
import { Logo } from "./brand/Logo";
import { Text } from "./ui/Text";

// In-app splash (Figma "Splash"). The native splash in app.json shows the
// trail mark on the same black background, so the hand-off is seamless;
// this version adds the wordmark and tagline while auth state resolves.
export default function SplashScreen() {
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View exiting={FadeOut.duration(300)} style={styles.container}>
      <Logo variant="lockup" size={56} />
      <Animated.View entering={reduceMotion ? undefined : FadeIn.delay(150).duration(400)}>
        <Text style={styles.tagline}>Every scent leaves a trail.</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: brand.black,
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
    paddingHorizontal: 24,
    zIndex: 10,
  },
  tagline: {
    fontFamily: fonts.regular,
    fontSize: 18,
    color: brand.textMuted,
    textAlign: "center",
  },
});
