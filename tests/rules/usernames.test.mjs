// Security-rule tests for unique @usernames. Run against the Firestore
// emulator with:  npm run test:rules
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
    projectId: "demo-scented-roots",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  // Two existing accounts without usernames, like today's users.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await db.doc("users/alice").set({ displayName: "Alice", followerCount: 0, followingCount: 0 });
    await db.doc("users/bob").set({ displayName: "Bob", followerCount: 0, followingCount: 0 });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();

// What lib/username.ts claimUsername() does.
function claim(db, uid, handle, previous) {
  const batch = db.batch();
  batch.set(db.doc(`usernames/${handle}`), { uid });
  batch.set(db.doc(`users/${uid}`), { username: handle }, { merge: true });
  if (previous) batch.delete(db.doc(`usernames/${previous}`));
  return batch.commit();
}

describe("claiming a username", () => {
  test("a free, well-formed handle can be claimed", async () => {
    await assertSucceeds(claim(as("alice"), "alice", "alice_scents"));
  });

  test("a handle someone else holds can't be claimed", async () => {
    await claim(as("alice"), "alice", "vetiver");
    await assertFails(claim(as("bob"), "bob", "vetiver"));
  });

  test("badly formed handles are refused", async () => {
    await assertFails(claim(as("alice"), "alice", "Al"));
    await assertFails(claim(as("alice"), "alice", "UPPER"));
    await assertFails(claim(as("alice"), "alice", "has-dash"));
    await assertFails(claim(as("alice"), "alice", "a".repeat(21)));
  });

  test("you can't reserve a handle for someone else", async () => {
    const db = as("alice");
    const batch = db.batch();
    batch.set(db.doc("usernames/stolen"), { uid: "bob" });
    await assertFails(batch.commit());
  });

  test("the reservation can't carry extra fields", async () => {
    const db = as("alice");
    const batch = db.batch();
    batch.set(db.doc("usernames/extra"), { uid: "alice", admin: true });
    batch.set(db.doc("users/alice"), { username: "extra" }, { merge: true });
    await assertFails(batch.commit());
  });

  test("a profile can't show a handle that isn't reserved for it", async () => {
    await assertFails(as("alice").doc("users/alice").set({ username: "ghost" }, { merge: true }));
    await claim(as("bob"), "bob", "bobs_handle");
    await assertFails(
      as("alice").doc("users/alice").set({ username: "bobs_handle" }, { merge: true }),
    );
  });

  test("a reservation can't be made without putting it on your profile", async () => {
    await assertFails(as("alice").doc("usernames/hoarded").set({ uid: "alice" }));
  });

  test("a new profile can be created with a claimed handle", async () => {
    const db = as("carol");
    const batch = db.batch();
    batch.set(db.doc("usernames/carol"), { uid: "carol" });
    batch.set(db.doc("users/carol"), { username: "carol", followerCount: 0, followingCount: 0 });
    await assertSucceeds(batch.commit());
  });
});

describe("changing and releasing a username", () => {
  test("switching handles releases the old one for others", async () => {
    await claim(as("alice"), "alice", "first_name");
    await assertSucceeds(claim(as("alice"), "alice", "second_name", "first_name"));
    await assertSucceeds(claim(as("bob"), "bob", "first_name"));
  });

  test("you can't drop a reservation your profile still shows", async () => {
    await claim(as("alice"), "alice", "keepme");
    await assertFails(as("alice").doc("usernames/keepme").delete());
  });

  test("you can't delete someone else's reservation", async () => {
    await claim(as("alice"), "alice", "alices");
    await assertFails(as("bob").doc("usernames/alices").delete());
  });

  test("after deleting your profile, your handle can be released", async () => {
    await claim(as("alice"), "alice", "leaving");
    await as("alice").doc("users/alice").delete();
    await assertSucceeds(as("alice").doc("usernames/leaving").delete());
  });

  test("editing other profile fields still works with or without a username", async () => {
    await assertSucceeds(as("bob").doc("users/bob").set({ bio: "hi" }, { merge: true }));
    await claim(as("alice"), "alice", "alice2");
    await assertSucceeds(as("alice").doc("users/alice").set({ bio: "hello" }, { merge: true }));
  });

  test("anyone signed in can check availability; signed-out can't", async () => {
    await claim(as("alice"), "alice", "visible");
    await assertSucceeds(as("bob").doc("usernames/visible").get());
    await assertFails(env.unauthenticatedContext().firestore().doc("usernames/visible").get());
  });
});
