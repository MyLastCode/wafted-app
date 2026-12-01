import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { Text } from "./ui/Text";
import { useTheme } from "../context/ThemeContext";
import { authErrorMessage } from "../lib/authErrors";
import {
  isGoogleSignInAvailable,
  SignInCancelled,
  signInWithProvider,
  SocialProvider,
} from "../lib/socialAuth";
import Button from "./ui/Button";

// "Continue with Google" (both platforms) and "Continue with Apple" (iOS
// only), with a divider above and the terms notice below. After sign-in the
// root layout's auth listener takes the user on to the Feed.
export default function SocialSignInButtons() {
  const router = useRouter();
  const { colors, theme } = useTheme();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [appleAvailable, setAppleAvailable] = useState(false);
  // False in Expo Go or a build made before Google Sign-In was added.
  const [googleAvailable] = useState(isGoogleSignInAvailable);

  useEffect(() => {
    if (Platform.OS !== "ios") return;
    AppleAuthentication.isAvailableAsync()
      .then(setAppleAvailable)
      .catch(() => {});
  }, []);

  const run = async (provider: SocialProvider) => {
    if (busy) return;
    setBusy(provider);
    try {
      await signInWithProvider(provider);
    } catch (e) {
      if (e instanceof SignInCancelled) return;
      console.error(`${provider} sign-in failed:`, e);
      Alert.alert(
        "Couldn't sign in",
        authErrorMessage(e, "Something went wrong. Please try again."),
      );
    } finally {
      setBusy(null);
    }
  };

  if (!googleAvailable && !appleAvailable) return null;

  return (
    <View style={styles.wrap}>
      <View style={styles.dividerRow}>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
        <Text style={[styles.or, { color: colors.secondaryText }]}>or</Text>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
      </View>

      {googleAvailable ? (
      <Button
        title="Continue with Google"
        variant="outline"
        onPress={() => run("google")}
        loading={busy === "google"}
        disabled={busy !== null}
        icon={<Ionicons name="logo-google" size={18} color={colors.text} />}
      />
      ) : null}

      {appleAvailable ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            theme === "dark"
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={999}
          style={[styles.apple, busy !== null && { opacity: 0.5 }]}
          onPress={() => run("apple")}
        />
      ) : null}

      <Text style={[styles.notice, { color: colors.secondaryText }]}>
        By continuing, you agree to the{" "}
        <Text
          style={{ color: colors.accentText }}
          onPress={() => router.push("/terms")}
        >
          Terms & Conditions
        </Text>{" "}
        and{" "}
        <Text
          style={{ color: colors.accentText }}
          onPress={() => router.push("/terms")}
        >
          Privacy Policy
        </Text>
        .
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  line: { flex: 1, height: StyleSheet.hairlineWidth },
  or: { fontSize: 13 },
  apple: { height: 50, width: "100%" },
  notice: { fontSize: 12, lineHeight: 17, textAlign: "center" },
});
