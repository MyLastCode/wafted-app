import { Image, ImageContentFit } from "expo-image";
import { ImageStyle, StyleProp } from "react-native";
import { useTheme } from "../context/ThemeContext";

// Cloudinary can resize on the fly, so a ~32px blurred copy of the same
// photo makes a near-instant placeholder: a blurred preview in the image's
// own colours instead of an empty box that pops.
function blurredPreview(uri: string): string | null {
  const marker = "/image/upload/";
  if (!uri.includes("res.cloudinary.com") || !uri.includes(marker)) return null;
  return uri.replace(marker, `${marker}w_32,q_30,e_blur:400/`);
}

type Props = {
  uri: string;
  style?: StyleProp<ImageStyle>;
  contentFit?: ImageContentFit;
  accessibilityLabel?: string;
};

// A photo from the network: shows a blurred preview while loading, then
// cross-fades to the real image, and caches it on disk for next time.
export default function RemoteImage({
  uri,
  style,
  contentFit = "cover",
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme();
  const preview = blurredPreview(uri);

  return (
    <Image
      source={{ uri }}
      placeholder={preview ? { uri: preview } : undefined}
      // Match the photo's fit so the preview doesn't jump when it swaps.
      placeholderContentFit={contentFit}
      contentFit={contentFit}
      transition={200}
      cachePolicy="memory-disk"
      recyclingKey={uri}
      // expo-image's style type is stricter than Image's; same shape here.
      style={[{ backgroundColor: colors.placeholder }, style as object]}
      accessibilityLabel={accessibilityLabel}
    />
  );
}
