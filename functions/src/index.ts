import { createPrivateKey, sign } from "node:crypto";
import { logger } from "firebase-functions";
import { defineSecret, defineString } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";

// Apple requires apps that offer Sign in with Apple to revoke the user's
// Apple tokens when they delete their account. That needs a client secret
// signed with a private key from the Apple Developer account, which must
// never ship inside the app, so it happens here.
//
// Set these up once (see README):
//   firebase functions:secrets:set APPLE_PRIVATE_KEY   (contents of the .p8 file)
//   APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_CLIENT_ID go in functions/.env
const APPLE_PRIVATE_KEY = defineSecret("APPLE_PRIVATE_KEY");
const APPLE_TEAM_ID = defineString("APPLE_TEAM_ID");
const APPLE_KEY_ID = defineString("APPLE_KEY_ID");
// For a native iOS app this is the bundle identifier.
const APPLE_CLIENT_ID = defineString("APPLE_CLIENT_ID", {
  default: "com.mylastcode.fragranceapp",
});

const base64url = (data: Buffer | string) =>
  Buffer.from(data).toString("base64url");

// Apple's "client secret" is a short-lived ES256 JWT signed with the .p8 key.
function appleClientSecret(): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "ES256", kid: APPLE_KEY_ID.value() };
  const payload = {
    iss: APPLE_TEAM_ID.value(),
    iat: now,
    exp: now + 5 * 60,
    aud: "https://appleid.apple.com",
    sub: APPLE_CLIENT_ID.value(),
  };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(
    JSON.stringify(payload),
  )}`;
  // Secrets pasted through the CLI sometimes keep literal "\n"s.
  const pem = APPLE_PRIVATE_KEY.value().replace(/\\n/g, "\n");
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: createPrivateKey(pem),
    dsaEncoding: "ieee-p1363", // JWTs want raw r||s, not DER
  });
  return `${unsigned}.${base64url(signature)}`;
}

async function applePost(path: string, params: Record<string, string>) {
  return fetch(`https://appleid.apple.com/auth/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString(),
  });
}

// Called by the app right before it deletes an Apple-linked account, with
// the authorization code from the sign-in the user just did to confirm.
export const revokeAppleToken = onCall(
  { secrets: [APPLE_PRIVATE_KEY] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in first.");
    }
    const code = request.data?.authorizationCode;
    if (typeof code !== "string" || !code) {
      throw new HttpsError("invalid-argument", "Missing authorizationCode.");
    }

    const clientId = APPLE_CLIENT_ID.value();
    const clientSecret = appleClientSecret();

    // 1. Trade the one-time code for a refresh token.
    const tokenRes = await applePost("token", {
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
    });
    const tokens = (await tokenRes.json().catch(() => ({}))) as {
      refresh_token?: string;
      error?: string;
    };
    if (!tokenRes.ok || !tokens.refresh_token) {
      logger.error("Apple token exchange failed", {
        uid: request.auth.uid,
        status: tokenRes.status,
        error: tokens.error,
      });
      throw new HttpsError(
        "failed-precondition",
        "Couldn't confirm your Apple sign-in. Please try again.",
      );
    }

    // 2. Revoke it. This also removes the app from the user's
    //    "Sign in with Apple" list in their Apple ID settings.
    const revokeRes = await applePost("revoke", {
      client_id: clientId,
      client_secret: clientSecret,
      token: tokens.refresh_token,
      token_type_hint: "refresh_token",
    });
    if (!revokeRes.ok) {
      logger.error("Apple token revoke failed", {
        uid: request.auth.uid,
        status: revokeRes.status,
      });
      throw new HttpsError("internal", "Couldn't disconnect your Apple ID.");
    }

    logger.info("Revoked Apple token", { uid: request.auth.uid });
    return { revoked: true };
  },
);
