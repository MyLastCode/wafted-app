import { useRouter } from "expo-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { auth } from "../../firebaseConfig";
import SocialSignInButtons from "../components/SocialSignInButtons";
import { TopoHero } from "../components/topo/TopoHero";
import Button from "../components/ui/Button";
import { Text } from "../components/ui/Text";
import TextField from "../components/ui/TextField";
import { useTheme } from "../context/ThemeContext";
import { authErrorMessage } from "../lib/authErrors";

const HEADLINE = ["Every scent\nleaves a trail."];

export default function LoginScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async () => {
    if (!email.trim() || !password) return;
    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      // The root layout's auth listener decides where to go (Feed, or
      // /verify-email if the address isn't verified yet).
    } catch (error) {
      Alert.alert(
        "Couldn't log in",
        authErrorMessage(error, "Something went wrong. Please try again."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
    >
      <TopoHero phrases={HEADLINE} />

      {/* Solid form area: nothing animates behind the inputs. */}
      <View style={styles.form}>
        <TextField
          placeholder="Email"
          accessibilityLabel="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
        />
        <TextField
          placeholder="Password"
          accessibilityLabel="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          textContentType="password"
        />
        <Text
          style={[styles.forgot, { color: colors.accentText }]}
          onPress={() =>
            router.push({
              pathname: "/forgot-password",
              params: email.trim() ? { email: email.trim() } : {},
            })
          }
          accessibilityRole="link"
          suppressHighlighting
        >
          Forgot password?
        </Text>

        <Button title="Log In" onPress={handleLogin} loading={loading} glow />

        <SocialSignInButtons />

        <Text
          style={[styles.toggle, { color: colors.secondaryText }]}
          onPress={() => router.push("/signup")}
          accessibilityRole="link"
          suppressHighlighting
        >
          Don&apos;t have an account?{" "}
          <Text style={[styles.toggleAction, { color: colors.accentText }]}>Sign up</Text>
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: { padding: 20, paddingTop: 24, paddingBottom: 32, gap: 14 },
  toggle: { textAlign: "center", fontSize: 14, marginTop: 6, paddingVertical: 12 },
  toggleAction: { fontWeight: "500" },
  forgot: {
    alignSelf: "flex-end",
    fontSize: 14,
    fontWeight: "500",
    marginTop: -4,
    paddingVertical: 12,
    paddingLeft: 12,
  },
});
