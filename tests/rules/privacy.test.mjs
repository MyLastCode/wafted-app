// Security-rule tests for private accounts and follow requests.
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
    projectId: "demo-scented-roots-privacy",
    firestore: { rules: readFileSync("firestore.rules", "utf8") },
  });
});

after(async () => {
  await env.cleanup();
});

// alice: private, followed by carol.  bob: public.  dave: a stranger.
// eve: an older account whose post has no `private` field at all.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const user = (uid, extra = {}) =>
      db.doc(`users/${uid}`).set({ displayName: uid, followerCount: 0, followingCount: 0, ...extra });
    await user("alice", { private: true, followerCount: 1 });
    await user("bob", { private: false });
    await user("carol", { followingCount: 1 });
    await user("dave");
    await user("eve");
    await db.doc("follows/carol_alice").set({ followerId: "carol", followingId: "alice" });

    const t = new Date("2026-11-30T12:00:00Z");
    await db.doc("posts/a1").set({ userId: "alice", private: true, createdAt: t, commentCount: 0, spritzCount: 0 });
    await db.doc("posts/b1").set({ userId: "bob", private: false, createdAt: t, commentCount: 0, spritzCount: 0 });
    await db.doc("posts/e1").set({ userId: "eve", createdAt: t, commentCount: 0, spritzCount: 0 });
    await db.doc("posts/a1/comments/c1").set({ userId: "carol", text: "nice" });

    await db.doc("stories/sa").set({ userId: "alice", private: true, note: "", createdAt: t });
    await db.doc("stories/sb").set({ userId: "bob", private: false, note: "", createdAt: t });

    await db.doc("fragrances/fa").set({ userId: "alice", private: true, name: "A" });
    await db.doc("fragrances/fb").set({ userId: "bob", private: false, name: "B" });
    await db.doc("fragrances/cat1").set({ status: "approved", name: "Catalog", accords: ["woody"] });
  });
});

const as = (uid) => env.authenticatedContext(uid).firestore();

describe("reading one document", () => {
  test("a private post: owner and followers yes, strangers no", async () => {
    await assertSucceeds(as("alice").doc("posts/a1").get());
    await assertSucceeds(as("carol").doc("posts/a1").get());
    await assertFails(as("dave").doc("posts/a1").get());
  });

  test("public posts, and old posts without the field, are readable", async () => {
    await assertSucceeds(as("dave").doc("posts/b1").get());
    await assertSucceeds(as("dave").doc("posts/e1").get());
  });

  test("a private account's bottles and stories are hidden from strangers", async () => {
    await assertFails(as("dave").doc("fragrances/fa").get());
    await assertSucceeds(as("carol").doc("fragrances/fa").get());
    await assertFails(as("dave").doc("stories/sa").get());
    await assertSucceeds(as("carol").doc("stories/sa").get());
  });

  test("profiles stay readable (name, photo, counts)", async () => {
    await assertSucceeds(as("dave").doc("users/alice").get());
  });

  test("comments on a private post: followers yes, strangers no", async () => {
    await assertSucceeds(as("carol").collection("posts/a1/comments").get());
    await assertFails(as("dave").collection("posts/a1/comments").get());
  });
});

describe("queries the app runs", () => {
  test("Feed: everyone's public posts, filtered on private == false", async () => {
    const q = as("dave").collection("posts").where("private", "==", false).orderBy("createdAt", "desc");
    await assertSucceeds(q.get());
  });

  test("an unfiltered query across everyone is refused", async () => {
    await assertFails(as("dave").collection("posts").orderBy("createdAt", "desc").get());
  });

  test("a follower can list one private account's posts", async () => {
    await assertSucceeds(as("carol").collection("posts").where("userId", "==", "alice").get());
  });

  test("a stranger can't list a private account's posts...", async () => {
    await assertFails(as("dave").collection("posts").where("userId", "==", "alice").get());
  });

  test("...but can list anyone's public posts with the filter", async () => {
    await assertSucceeds(
      as("dave").collection("posts").where("userId", "==", "bob").where("private", "==", false).get(),
    );
  });

  test("owners can list all of their own posts", async () => {
    await assertSucceeds(as("alice").collection("posts").where("userId", "==", "alice").get());
  });

  test("old posts without the field: owner lists them; they stay out of shared lists", async () => {
    await assertSucceeds(as("eve").collection("posts").where("userId", "==", "eve").get());
    const pub = await as("dave").collection("posts").where("private", "==", false).get();
    if (pub.docs.some((d) => d.id === "e1")) throw new Error("legacy post leaked into a list");
  });

  test("a stranger's unfiltered query never returns private posts", async () => {
    // Either refused outright, or (if ever allowed) must not include a1.
    try {
      const snap = await as("dave").collection("posts").get();
      if (snap.docs.some((d) => d.id === "a1")) throw new Error("private post leaked");
      throw new Error("unfiltered query was allowed");
    } catch (e) {
      if (e.code !== "permission-denied") throw e;
    }
  });

  test("Feed: private posts from several followed accounts in one `in` query", async () => {
    const q = as("carol")
      .collection("posts")
      .where("userId", "in", ["alice"])
      .where("private", "==", true);
    await assertSucceeds(q.get());
  });

  test("an `in` query is refused if it includes a private account you don't follow", async () => {
    const q = as("dave")
      .collection("posts")
      .where("userId", "in", ["alice"])
      .where("private", "==", true);
    await assertFails(q.get());
  });

  test("Feed: me + people I follow (private and public) in one `in` query, newest first", async () => {
    await env.withSecurityRulesDisabled((ctx) =>
      ctx.firestore().doc("follows/carol_bob").set({ followerId: "carol", followingId: "bob" }),
    );
    const q = as("carol")
      .collection("posts")
      .where("userId", "in", ["carol", "alice", "bob"])
      .orderBy("createdAt", "desc")
      .limit(50);
    await assertSucceeds(q.get());
  });

  test("Feed: an account you don't follow can't ride along in the `in` list", async () => {
    const q = as("carol")
      .collection("posts")
      .where("userId", "in", ["carol", "bob"])
      .orderBy("createdAt", "desc");
    await assertFails(q.get());
  });

  test("Stories: me + people I follow, last 24 hours", async () => {
    const q = as("carol")
      .collection("stories")
      .where("userId", "in", ["carol", "alice"])
      .where("createdAt", ">=", new Date("2026-11-29T00:00:00Z"))
      .orderBy("createdAt", "desc");
    await assertSucceeds(q.get());
  });

  test("Stories: a stranger can't sneak a private account into that query", async () => {
    const q = as("dave")
      .collection("stories")
      .where("userId", "in", ["dave", "alice"])
      .where("createdAt", ">=", new Date("2026-11-29T00:00:00Z"))
      .orderBy("createdAt", "desc");
    await assertFails(q.get());
  });

  test("Fragrance page: counting public owners of a catalog bottle", async () => {
    await assertSucceeds(
      as("dave")
        .collection("fragrances")
        .where("catalogFragranceId", "==", "cat1")
        .where("private", "==", false)
        .get(),
    );
  });

  test("Stories: recent public stories", async () => {
    const q = as("dave")
      .collection("stories")
      .where("private", "==", false)
      .where("createdAt", ">=", new Date("2026-11-29T00:00:00Z"))
      .orderBy("createdAt", "desc");
    await assertSucceeds(q.get());
  });

  test("Catalog and recommendations stay open to everyone", async () => {
    await assertSucceeds(as("dave").collection("fragrances").where("status", "==", "approved").get());
    await assertSucceeds(
      as("dave")
        .collection("fragrances")
        .where("accords", "array-contains-any", ["woody"])
        .where("status", "==", "approved")
        .get(),
    );
  });

  test("Discover: other collectors' public bottles", async () => {
    await assertSucceeds(
      as("dave")
        .collection("fragrances")
        .where("userId", "in", ["alice", "bob"])
        .where("private", "==", false)
        .get(),
    );
  });

  test("your own comments and spritzes across posts, but nobody else's", async () => {
    await assertSucceeds(as("carol").collectionGroup("comments").where("userId", "==", "carol").get());
    await assertFails(as("dave").collectionGroup("comments").where("userId", "==", "carol").get());
  });
});

describe("writing content", () => {
  test("new posts must carry the owner's privacy", async () => {
    const base = { userId: "alice", commentCount: 0, spritzCount: 0, createdAt: new Date() };
    await assertFails(as("alice").collection("posts").add({ ...base, private: false }));
    await assertFails(as("alice").collection("posts").add(base));
    await assertSucceeds(as("alice").collection("posts").add({ ...base, private: true }));
    await assertSucceeds(
      as("bob").collection("posts").add({ ...base, userId: "bob", private: false }),
    );
  });

  test("strangers can't comment or spritz on a private post", async () => {
    await assertFails(as("dave").doc("posts/a1/comments/x").set({ userId: "dave", text: "hi" }));
    await assertFails(as("dave").doc("posts/a1/spritzes/dave").set({ userId: "dave" }));
    await assertSucceeds(as("carol").doc("posts/a1/comments/x").set({ userId: "carol", text: "hi" }));
  });

  test("switching to public: profile first, then each post and story", async () => {
    await assertSucceeds(as("alice").doc("users/alice").set({ private: false }, { merge: true }));
    await assertSucceeds(as("alice").doc("posts/a1").update({ private: false }));
    await assertSucceeds(as("alice").doc("stories/sa").update({ private: false }));
    await assertSucceeds(as("alice").doc("fragrances/fa").update({ private: false }));
  });

  test("an old doc gets its privacy field on the owner's next launch", async () => {
    await assertSucceeds(as("eve").doc("posts/e1").update({ private: false }));
  });

  test("nobody else can re-mark your content", async () => {
    await assertFails(as("dave").doc("posts/b1").update({ private: true }));
    await assertFails(as("dave").doc("stories/sb").update({ private: true }));
  });
});

describe("following and requests", () => {
  const follow = (db, follower, following) => {
    const batch = db.batch();
    batch.set(db.doc(`follows/${follower}_${following}`), { followerId: follower, followingId: following });
    batch.set(db.doc(`users/${follower}`), { followingCount: 1 }, { merge: true });
    batch.set(db.doc(`users/${following}`), { followerCount: following === "alice" ? 2 : 1 }, { merge: true });
    return batch.commit();
  };

  test("public accounts can be followed straight away", async () => {
    await assertSucceeds(follow(as("dave"), "dave", "bob"));
  });

  test("private accounts can't be followed without approval", async () => {
    await assertFails(follow(as("dave"), "dave", "alice"));
  });

  test("you can request to follow a private account, not a public one", async () => {
    const req = (db, target) =>
      db.doc(`followRequests/dave_${target}`).set({ requesterId: "dave", targetId: target, createdAt: new Date() });
    await assertSucceeds(req(as("dave"), "alice"));
    await assertFails(req(as("dave"), "bob"));
  });

  test("you can't send a request for someone else", async () => {
    await assertFails(
      as("dave").doc("followRequests/eve_alice").set({ requesterId: "eve", targetId: "alice", createdAt: new Date() }),
    );
  });

  describe("with a pending request from dave to alice", () => {
    beforeEach(async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await ctx.firestore().doc("followRequests/dave_alice").set({
          requesterId: "dave",
          targetId: "alice",
          createdAt: new Date(),
        });
      });
    });

    // What lib/privacy.ts approveRequest() does.
    const approve = (db) => {
      const batch = db.batch();
      batch.set(db.doc("follows/dave_alice"), { followerId: "dave", followingId: "alice" });
      batch.delete(db.doc("followRequests/dave_alice"));
      batch.set(db.doc("users/alice"), { followerCount: 2, approvedFollower: "dave" }, { merge: true });
      batch.set(db.doc("users/dave"), { followingCount: 1 }, { merge: true });
      return batch.commit();
    };

    test("alice sees her incoming requests; others can't", async () => {
      await assertSucceeds(as("alice").collection("followRequests").where("targetId", "==", "alice").get());
      await assertFails(as("bob").collection("followRequests").where("targetId", "==", "alice").get());
      await assertSucceeds(as("dave").doc("followRequests/dave_alice").get());
    });

    test("alice approves: dave follows her and can now see her posts", async () => {
      await assertSucceeds(approve(as("alice")));
      await assertSucceeds(as("dave").doc("posts/a1").get());
    });

    test("only alice can approve", async () => {
      await assertFails(approve(as("eve")));
      await assertFails(approve(as("dave")));
    });

    test("approval can't skip removing the request", async () => {
      const db = as("alice");
      const batch = db.batch();
      batch.set(db.doc("follows/dave_alice"), { followerId: "dave", followingId: "alice" });
      await assertFails(batch.commit());
    });

    test("follower counts can't be bumped without a real approval", async () => {
      await assertFails(
        as("alice").doc("users/alice").set({ followerCount: 5, approvedFollower: "dave" }, { merge: true }),
      );
    });

    test("alice declines, or dave cancels", async () => {
      await assertSucceeds(as("alice").doc("followRequests/dave_alice").delete());
    });

    test("dave can cancel his own request", async () => {
      await assertSucceeds(as("dave").doc("followRequests/dave_alice").delete());
    });
  });
});
