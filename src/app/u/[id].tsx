import { Redirect, useLocalSearchParams } from "expo-router";

// Entry point for shared profile links (https://<domain>/u/<id>, see
// src/lib/profileLink.ts). Kept short so the link and QR code stay small;
// it just forwards to the real profile screen.
export default function ProfileLinkRedirect() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!id) return <Redirect href="/feed" />;
  return <Redirect href={{ pathname: "/user/[id]", params: { id } }} />;
}
