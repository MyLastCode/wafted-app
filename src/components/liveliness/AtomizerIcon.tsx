import { memo } from "react";
import { View } from "react-native";

// The v3 "atomizer" line icon (Figma SpritzButton): a small rounded bottle
// with a pump cap and three mist dots trailing up and to the right from
// the nozzle. 24 pt, stroke 1.8, built from Views so it needs no SVG.
function AtomizerIconBase({ color, size = 24 }: { color: string; size?: number }) {
  const s = size / 24;
  const dot = (left: number, top: number, d: number) => (
    <View
      style={{
        position: "absolute",
        left: left * s,
        top: top * s,
        width: d * s,
        height: d * s,
        borderRadius: (d * s) / 2,
        backgroundColor: color,
      }}
    />
  );
  return (
    <View style={{ width: size, height: size }} accessible={false}>
      {/* Pump cap */}
      <View
        style={{
          position: "absolute",
          left: 6 * s,
          top: 5 * s,
          width: 6.5 * s,
          height: 4.5 * s,
          borderWidth: 1.8 * s,
          borderColor: color,
          borderTopLeftRadius: 1.5 * s,
          borderTopRightRadius: 1.5 * s,
        }}
      />
      {/* Bottle */}
      <View
        style={{
          position: "absolute",
          left: 3 * s,
          top: 9 * s,
          width: 13 * s,
          height: 13.5 * s,
          borderWidth: 1.8 * s,
          borderColor: color,
          borderRadius: 3.5 * s,
        }}
      />
      {/* Mist */}
      {dot(14, 5.2, 2)}
      {dot(16.6, 3.2, 1.8)}
      {dot(19.2, 1.2, 1.6)}
    </View>
  );
}

export const AtomizerIcon = memo(AtomizerIconBase);
