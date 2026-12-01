import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";
import {
    createUserWithEmailAndPassword,
    sendEmailVerification,
} from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { useCallback, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../components/ui/Text";
import { auth, db } from "../../firebaseConfig";
import SocialSignInButtons from "../components/SocialSignInButtons";
import { TopoHero } from "../components/topo/TopoHero";
import Button from "../components/ui/Button";
import TextField from "../components/ui/TextField";
import { authErrorMessage } from "../lib/authErrors";
import { PASSWORD_HINT, passwordProblem } from "../lib/passwordRules";
import { useTheme } from "../context/ThemeContext";

// Set by terms.tsx when the user taps "Accept & Continue".
export const TERMS_ACCEPTED_KEY = "termsAcceptedDraft";

export default function SignUpScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If they read the terms and accepted, tick the box when they come back.
  useFocusEffect(
    useCallback(() => {
      AsyncStorage.getItem(TERMS_ACCEPTED_KEY).then((value) => {
        if (value === "1") setAgreed(true);
      });
    }, []),
  );

  const handleSignUp = async () => {
    setError(null);
    if (!email.trim()) return setError("Enter your email.");
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    if (password !== confirm) return setError("Passwords don't match.");
    if (!agreed) return setError("Please agree to the Terms & Conditions.");

    setLoading(true);
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      await sendEmailVerification(cred.user);

      // Record consent alongside the profile doc.
      await setDoc(
        doc(db, "users", cred.user.uid),
        {
          email: cred.user.email,
          displayName: "",
          bio: "",
          photoURL: null,
          termsAcceptedAt: serverTimestamp(),
        },
        { merge: true },
      );

      await AsyncStorage.removeItem(TERMS_ACCEPTED_KEY);
      router.replace("/verify-email");
    } catch (e) {
      Alert.alert(
        "Couldn't create account",
        authErrorMessage(e, "Something went wrong. Please try again."),
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      keyboardShouldPersistTaps="handled"
    >
      {/* Shorter, calmer version of the Login hero. */}
      <TopoHero phrases={["Join wafted"]} height={230} trailSize={120} intensity={0.7} />

      <View style={styles.form}>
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
          autoComplete="new-password"
          hint={PASSWORD_HINT}
        />
        <TextField
          placeholder="Confirm password"
          value={confirm}
          onChangeText={setConfirm}
          secureTextEntry
          error={error}
        />

        <View style={styles.termsRow}>
          <Pressable
            onPress={() => setAgreed(!agreed)}
            hitSlop={11}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: agreed }}
            accessibilityLabel="I agree to the Terms & Conditions and Privacy Policy"
            style={[
              styles.checkbox,
              agreed
                ? { backgroundColor: colors.accent }
                : { borderWidth: 1.5, borderColor: colors.border },
            ]}
          >
            {agreed ? (
              <Ionicons name="checkmark" size={15} color={colors.onAccent} />
            ) : null}
          </Pressable>
          <Text style={[styles.termsText, { color: colors.secondaryText }]}>
            I agree to the{" "}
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
          </Text>
        </View>

        <Button title="Sign Up" onPress={handleSignUp} loading={loading} glow />

        <SocialSignInButtons />

        <Text
          style={[styles.toggle, { color: colors.secondaryText }]}
          onPress={() => router.replace("/login")}
          accessibilityRole="link"
          suppressHighlighting
        >
          Already have an account?{" "}
          <Text style={[styles.toggleAction, { color: colors.accentText }]}>Log in</Text>
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: { padding: 20, paddingTop: 24, paddingBottom: 32, gap: 12 },
  termsRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    paddingVertical: 4,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  termsText: { flex: 1, fontSize: 13, lineHeight: 19 },
  toggle: { textAlign: "center", fontSize: 14, marginTop: 4, paddingVertical: 12 },
  toggleAction: { fontWeight: "500" },
});
