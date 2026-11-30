import { Ionicons } from "@expo/vector-icons";
import { Modal, Platform, Pressable, Share, StyleSheet, Text, View } from "react-native";
import { fonts } from "../constants/fonts";
import { radii, ThemeColors } from "../constants/theme";
import { useTheme } from "../context/ThemeContext";
import { profileLink } from "../lib/profileLink";
import { QRCode } from "./QRCode";
import Avatar from "./ui/Avatar";
import Button from "./ui/Button";

export type ShareProfileTarget = {
  userId: string;
  displayName?: string | null;
  photoURL?: string | null;
};

const QR_SIZE = 220;

// Bottom sheet with a scannable QR code for a profile and a button that
// opens the system share sheet with the profile link. Pass `target` to
// show it, null to hide.
export function ShareProfileSheet({
  target,
  isSelf,
  onClose,
}: {
  target: ShareProfileTarget | null;
  isSelf: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const link = target ? profileLink(target.userId) : "";
  const name = target?.displayName || "this collector";

  const handleShare = async () => {
    if (!target) return;
    const message = isSelf
      ? `Follow my fragrance collection on ScentedRoots: ${link}`
      : `Check out ${name}'s fragrance collection on ScentedRoots: ${link}`;
    try {
      // iOS shows `url` as a rich link and appends it itself, so only pass
      // the text there; Android only reads `message`.
      await Share.share(
        Platform.OS === "ios"
          ? { message: message.replace(` ${link}`, ""), url: link }
          : { message },
      );
    } catch (error) {
      console.error("Error sharing profile:", error);
    }
  };

  return (
    <Modal
      visible={target !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        {/* Stops taps on the sheet itself from closing it. */}
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Avatar name={target?.displayName} photoURL={target?.photoURL} size={56} />
            <Text style={styles.name} numberOfLines={1}>
              {target?.displayName || "Collector"}
            </Text>
            <Text style={styles.hint}>
              {isSelf
                ? "Have a friend scan this to follow you"
                : "Scan to view this collection"}
            </Text>
          </View>

          {/* Always dark-on-white: inverted QR codes don't scan everywhere. */}
          <View style={styles.qrCard}>
            {target ? <QRCode value={link} size={QR_SIZE} /> : null}
          </View>

          <Text style={styles.link} numberOfLines={1} selectable>
            {link.replace("https://", "")}
          </Text>

          <View style={styles.actions}>
            <Button
              title="Share Link"
              onPress={handleShare}
              icon={<Ionicons name="share-outline" size={18} color={colors.onAccent} />}
            />
            <Button title="Done" variant="outline" onPress={onClose} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function createStyles(colors: ThemeColors) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: "flex-end",
      backgroundColor: "rgba(0,0,0,0.4)",
    },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radii.xl,
      borderTopRightRadius: radii.xl,
      paddingHorizontal: 20,
      paddingTop: 24,
      paddingBottom: 34,
      alignItems: "center",
    },
    header: { alignItems: "center", gap: 6, marginBottom: 20 },
    name: {
      fontFamily: fonts.serifSemiBold,
      fontSize: 20,
      color: colors.text,
      marginTop: 4,
    },
    hint: { fontSize: 14, color: colors.secondaryText },
    qrCard: {
      padding: 8,
      borderRadius: radii.xl,
      backgroundColor: "#FFFFFF",
      borderWidth: 1,
      borderColor: colors.border,
    },
    link: {
      fontSize: 13,
      color: colors.tertiaryText,
      marginTop: 14,
      maxWidth: "100%",
    },
    actions: { alignSelf: "stretch", gap: 10, marginTop: 20 },
  });
}
