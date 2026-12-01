import { useRouter } from "expo-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../components/ui/Text";
import { auth } from "../../firebaseConfig";
import SocialSignInButtons from "../components/SocialSignInButtons";
import { TopoHero } from "../components/topo/TopoHero";
import Button from "../components/ui/Button";
import TextField from "../components/ui/TextField";
import { useTheme } from "../context/ThemeContext";
import { authErrorMessage } from "../lib/authErrors";

// Rotated in the header, a few seconds each.
const HERO_PHRASES = [
  "Map the scents that make you.",
  "Every scent leaves a trail.",
  "Curate your scent story.",
];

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
      <TopoHero phrases={HERO_PHRASES} />

      <View style={styles.form}>
        <Text style={[styles.title, { color: colors.text }]}>Log In</Text>
        <Text style={[styles.subtitle, { color: colors.secondaryText }]}>
          Welcome back to your collection.
        </Text>

        <TextField
          placeholder="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <TextField
          placeholder="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
        />
        <Text
          style={[styles.forgot, { color: colors.accentText }]}
          onPress={() =>
            router.push({
              pathname: "/forgot-password",
              params: email.trim() ? { email: email.trim() } : {},
            })
          }
          suppressHighlighting
        >
          Forgot password?
        </Text>

        <Button title="Log In" onPress={handleLogin} loading={loading} />

        <SocialSignInButtons />

        <Text
          style={[styles.toggle, { color: colors.accentText }]}
          onPress={() => router.push("/signup")}
        >
          Don&apos;t have an account? Sign up
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: { padding: 20, paddingTop: 28, gap: 14 },
  title: { fontSize: 28, fontWeight: "700" },
  subtitle: { fontSize: 14, marginTop: -8 },
  toggle: { textAlign: "center", fontSize: 14, marginTop: 6 },
  forgot: {
    alignSelf: "flex-end",
    fontSize: 14,
    fontWeight: "600",
    marginTop: -4,
    paddingVertical: 4,
  },
});
