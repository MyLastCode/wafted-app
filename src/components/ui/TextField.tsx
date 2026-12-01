import { useState } from "react";
import { StyleSheet, TextInputProps, View } from "react-native";
import { radii } from "../../constants/theme";
import { useTheme } from "../../context/ThemeContext";
import { Text, TextInput } from "./Text";

type Props = TextInputProps & {
  label?: string;
  error?: string | null;
  // Helper text shown under the field when there's no error.
  hint?: string;
};

// Inputs: Graphite fill on dark (#F2F4F3 on light), a hairline border that
// turns Mist (Trail Mint Deep on light) at 1.5 px on focus, red on error.
export default function TextField({
  label,
  error,
  hint,
  style,
  multiline,
  onFocus,
  onBlur,
  ...rest
}: Props) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const borderWidth = focused || error ? 1.5 : 1;
  const borderColor = error ? colors.error : focused ? colors.focus : colors.inputBorder;

  return (
    <View style={styles.wrapper}>
      {label ? (
        <Text style={[styles.label, { color: colors.text }]}>{label}</Text>
      ) : null}
      <TextInput
        placeholderTextColor={colors.inputPlaceholder}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          {
            color: colors.text,
            backgroundColor: colors.inputBackground,
            borderColor,
            borderWidth,
            // Keep the text still when the border thickens.
            paddingHorizontal: 15 - borderWidth,
            paddingVertical: 14 - borderWidth,
          },
          multiline && styles.multiline,
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text style={[styles.helper, { color: colors.error }]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.helper, { color: colors.secondaryText }]}>{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  label: { fontSize: 15, fontWeight: "500" },
  input: {
    borderRadius: radii.lg,
    borderCurve: "continuous",
    fontSize: 16,
    minHeight: 50,
  },
  multiline: { minHeight: 100, textAlignVertical: "top" },
  helper: { fontSize: 13 },
});
