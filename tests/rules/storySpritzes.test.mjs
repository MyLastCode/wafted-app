// Security-rule tests for spritzes on "Wearing today" stories.
// Run against the Firestore emulator with:  npm run test:rules
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { after, before, beforeEach, describe, test } from "node:test";

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-scented-roots-story-spritz",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await env.cleanup();
});

// alice: private, followed by carol.  bob: public.  dave: a stranger.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc("users/alice").set({ displayName: "alice", private: true });
    await db.doc("users/bob").set({ displayName: "bob", private: false });
    await db.doc("users/carol").set({ displayName: "carol" });
    await db.doc("users/dave").set({ displayName: "dave" });
    await db.doc("follows/carol_alice").set({ followerId: "carol", followingId: "alice" });
    const t = new Date("2026-12-01T12:00:00Z");
    await db.doc("stories/sa").set({ userId: "alice", private: true, note: "", createdAt: t });
    await db.doc("stories/sb").set({ userId: "bob", private: false, note: "", createdAt: t });
    await db.doc("stories/sb/spritzes/carol").set({ userId: "carol", displayName: "carol", photoURL: null, createdAt: t });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();
const spritz = (uid, extra = {}) => ({ userId: uid, displayName: uid, photoURL: null, createdAt: new Date(), ...extra });

describe("spritzing a story", () => {
  test("anyone who can see a public story can spritz it, with an emoji", async () => {
    await assertSucceeds(as("dave").doc("stories/sb/spritzes/dave").set(spritz("dave", { emoji: "🔥" })));
  });

  test("a private story: approved followers yes, strangers no", async () => {
    await assertSucceeds(as("carol").doc("stories/sa/spritzes/carol").set(spritz("carol")));
    await assertFails(as("dave").doc("stories/sa/spritzes/dave").set(spritz("dave")));
  });

  test("only as yourself, not on your own story, no extra fields", async () => {
    await assertFails(as("dave").doc("stories/sb/spritzes/carol").set(spritz("carol")));
    await assertFails(as("bob").doc("stories/sb/spritzes/bob").set(spritz("bob")));
    await assertFails(as("dave").doc("stories/sb/spritzes/dave").set(spritz("dave", { count: 99 })));
    await assertFails(as("dave").doc("stories/sb/spritzes/dave").set(spritz("dave", { emoji: "x".repeat(20) })));
  });

  test("you can take your own spritz back, not someone else's", async () => {
    await assertSucceeds(as("carol").doc("stories/sb/spritzes/carol").delete());
    await assertFails(as("dave").doc("stories/sb/spritzes/carol").delete());
  });
});

describe("reading story spritzes", () => {
  test("the owner sees who spritzed; others only their own", async () => {
    await assertSucceeds(as("bob").collection("stories/sb/spritzes").get());
    await assertSucceeds(as("carol").doc("stories/sb/spritzes/carol").get());
    await assertFails(as("dave").collection("stories/sb/spritzes").get());
    await assertFails(as("dave").doc("stories/sb/spritzes/carol").get());
  });
});
