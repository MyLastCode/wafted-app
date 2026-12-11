import { create } from "qrcode";
import { useMemo } from "react";
import { View } from "react-native";

type Props = {
  value: string;
  size: number;
  color?: string;
  backgroundColor?: string;
};

// QR code drawn with plain Views, so it needs no native module (works in the
// existing dev build and Expo Go). Each row's dark modules are merged into
// runs, which keeps the view count low.
export function QRCode({
  value,
  size,
  color = "#000000",
  backgroundColor = "#FFFFFF",
}: Props) {
  const { count, runs } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: "M" });
    const n = modules.size;
    const found: { row: number; col: number; len: number }[] = [];
    for (let row = 0; row < n; row++) {
      let col = 0;
      while (col < n) {
        if (!modules.get(row, col)) {
          col++;
          continue;
        }
        const start = col;
        while (col < n && modules.get(row, col)) col++;
        found.push({ row, col: start, len: col - start });
      }
    }
    return { count: n, runs: found };
  }, [value]);

  // 4-module quiet zone on each side, which scanners need.
  const cell = size / (count + 8);
  const offset = cell * 4;

  return (
    <View
      style={{ width: size, height: size, backgroundColor }}
      accessible
      accessibilityRole="image"
      accessibilityLabel="QR code"
    >
      {runs.map(({ row, col, len }) => (
        <View
          key={`${row}-${col}`}
          style={{
            position: "absolute",
            top: offset + row * cell,
            left: offset + col * cell,
            // Slight overlap hides hairline gaps between rows on some screens.
            width: len * cell + 0.5,
            height: cell + 0.5,
            backgroundColor: color,
          }}
        />
      ))}
    </View>
  );
}
