import { ConfigContext, ExpoConfig } from "expo/config";

// Static settings live in app.json; this file only adds what depends on
// environment variables.
//
// Google Sign-In on iOS needs a URL scheme made from the iOS client ID
// ("123-abc.apps.googleusercontent.com" -> "com.googleusercontent.apps.123-abc").
// True on EAS iOS builds and local `expo run:ios` / `expo prebuild` (which
// generates the iOS project unless limited to --platform android).
function isIosBuild(): boolean {
  if (process.env.EAS_BUILD_PLATFORM) return process.env.EAS_BUILD_PLATFORM === "ios";
  const args = process.argv;
  if (args.includes("run:ios")) return true;
  if (args.includes("prebuild")) {
    const i = args.findIndex((a) => a === "--platform" || a === "-p");
    return i === -1 || args[i + 1] !== "android";
  }
  return false;
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const plugins = [...(config.plugins ?? [])];

  if (iosClientId) {
    const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.replace(
      ".apps.googleusercontent.com",
      "",
    )}`;
    plugins.push(["@react-native-google-signin/google-signin", { iosUrlScheme }]);
  } else if (isIosBuild() && !(globalThis as any).__warnedGoogleIosClientId) {
    // Only matters when building the iOS app, so stay quiet for
    // `expo start`, `expo install`, Android builds, etc. Expo CLI loads this
    // file several times per command; warn only once.
    (globalThis as any).__warnedGoogleIosClientId = true;
    console.warn(
      "EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID is not set: Google Sign-In won't work in iOS builds.",
    );
  }

  // Profile share links (https://<domain>/u/<id>) open the app directly when
  // it's installed. Must match SHARE_DOMAIN in src/lib/profileLink.ts and the
  // files in hosting/.well-known/.
  // Fixed default rather than built from .env: EAS builds don't get .env.
  const shareDomain =
    process.env.EXPO_PUBLIC_SHARE_DOMAIN || "fragrance-app-cf526.web.app";

  // iOS Universal Links need the Associated Domains capability on the App ID
  // and in the provisioning profile, or the iOS build fails. Off until that's
  // set up: build with ENABLE_ASSOCIATED_DOMAINS=1 to turn it on. Without it,
  // shared links on iPhone open the web page (hosting/u.html), whose
  // "Open in ScentedRoots" button still opens the app.
  const enableAssociatedDomains = process.env.ENABLE_ASSOCIATED_DOMAINS === "1";
  const ios = enableAssociatedDomains
    ? {
        ...config.ios,
        associatedDomains: [
          ...(config.ios?.associatedDomains ?? []),
          `applinks:${shareDomain}`,
        ],
      }
    : config.ios;
  const android = {
    ...config.android,
    intentFilters: [
      ...(config.android?.intentFilters ?? []),
      {
        action: "VIEW",
        autoVerify: true,
        data: [{ scheme: "https", host: shareDomain, pathPrefix: "/u/" }],
        category: ["BROWSABLE", "DEFAULT"],
      },
    ],
  };

  return { ...config, ios, android, plugins } as ExpoConfig;
};
