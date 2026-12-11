// Shareable profile links: https://<domain>/u/<userId>
//
// The same URL works for everyone:
// - App installed: iOS Universal Links / Android App Links open it straight
//   in the app, where src/app/u/[id].tsx forwards to the profile.
// - App not installed: the browser loads hosting/u.html (Firebase Hosting),
//   which tries the app and otherwise sends them to the App Store / Play Store.
//
// Keep this domain in sync with app.config.ts (associatedDomains /
// intentFilters) and the files in hosting/.well-known/.
export const SHARE_DOMAIN =
  process.env.EXPO_PUBLIC_SHARE_DOMAIN || "fragrance-app-cf526.web.app";

export function profileLink(userId: string): string {
  return `https://${SHARE_DOMAIN}/u/${encodeURIComponent(userId)}`;
}
