import { Switch } from "react-native";
import { useTheme } from "../../context/ThemeContext";
import { haptics } from "../../lib/haptics";

// The v3 switch: accent track when on, placeholder when off, white knob.
// The platform Switch already slides its knob natively, which matches the
// design closely, so this only themes it and adds the selection haptic.
export function Toggle({
  value,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (value: boolean) => void;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  return (
    <Switch
      value={value}
      onValueChange={(v) => {
        // Fire before the change, so turning haptics off still gives one
        // last tap and turning them on doesn't.
        haptics.select();
        onValueChange(v);
      }}
      trackColor={{ false: colors.placeholder, true: colors.accent }}
      thumbColor="#FFFFFF"
      ios_backgroundColor={colors.placeholder}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
