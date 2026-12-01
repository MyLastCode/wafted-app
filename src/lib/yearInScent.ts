import { collection, getDocs, orderBy, query, Timestamp, where } from "firebase/firestore";
import { auth, db } from "../../firebaseConfig";
import { ACCORD_FAMILIES, AccordFamily } from "../constants/accords";
import { fetchCollection, Fragrance } from "../services/collectionCache";
import { accordProfile } from "./accordProfile";

// Year in Scent: a user's year, told as a few story cards. Everything is
// read from their own fragrances, "Wearing today" stories (our wear log)
// and posts, so there's no extra tracking.

export type YearInScent = {
  year: number;
  displayName: string;
  username: string | null;
  photoURL: string | null;
  // Bottles added this year.
  added: number;
  addedNames: string[];
  // e.g. 10.7: one bottle every N days so far this year.
  daysPerBottle: number | null;
  // Accord families that first appeared on the shelf this year.
  newFamilies: AccordFamily[];
  // Collection size at the end of the year (or now).
  shelfSize: number;
  // Wears = "Wearing today" stories.
  wears: number;
  wearDays: number;
  longestStreak: number;
  mostWorn: { name: string; house: string; photoURL: string | null; times: number; families: AccordFamily[] } | null;
  busiestMonth: { month: string; wears: number } | null;
  // Spritzes on posts made this year.
  spritzes: number;
  posts: number;
  // The shelf's scent profile (families with percentages, strongest first).
  profile: { family: AccordFamily; label: string; percent: number }[];
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const LABELS = new Map(ACCORD_FAMILIES.map((f) => [f.key, f.label]));

const toDate = (v: unknown): Date | null =>
  v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : null;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

// Which year to celebrate: this year from December, last year in January.
export function wrapUpYear(now = new Date()): number | null {
  if (now.getMonth() === 11) return now.getFullYear();
  if (now.getMonth() === 0) return now.getFullYear() - 1;
  return null;
}

function familiesOf(f: Pick<Fragrance, "accords" | "notes">): AccordFamily[] {
  return accordProfile({ accords: f.accords, notes: f.notes }, 3).map((s) => s.family);
}

export function longestStreak(dates: Date[]): number {
  const days = [...new Set(dates.map((d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()))].sort(
    (a, b) => a - b,
  );
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const t of days) {
    // 1.5 days tolerates the hour lost or gained at daylight-saving changes.
    run = prev !== null && t - prev < 1.5 * 86400000 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  return best;
}

export async function loadYearInScent(year: number, now = new Date()): Promise<YearInScent> {
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in");
  const start = new Date(year, 0, 1);
  const end = new Date(year + 1, 0, 1);
  const inYear = (d: Date | null) => !!d && d >= start && d < end;

  const [collectionData, storySnap, postSnap] = await Promise.all([
    fetchCollection(),
    getDocs(
      query(
        collection(db, "stories"),
        where("userId", "==", user.uid),
        where("createdAt", ">=", start),
        where("createdAt", "<", end),
        orderBy("createdAt", "desc"),
      ),
    ),
    getDocs(query(collection(db, "posts"), where("userId", "==", user.uid))),
  ]);

  const fragrances = collectionData?.fragrances ?? [];
  const profileData = collectionData?.profile;
  const created = (f: Fragrance) => toDate((f as unknown as { createdAt?: unknown }).createdAt);

  // Bottles added.
  const addedThisYear = fragrances.filter((f) => inYear(created(f)));
  const before = fragrances.filter((f) => {
    const d = created(f);
    return !d || d < start;
  });
  const elapsedDays = Math.max(1, Math.min(now.getTime(), end.getTime()) - start.getTime()) / 86400000;
  const oldFamilies = new Set(before.flatMap(familiesOf));
  const newFamilies = [...new Set(addedThisYear.flatMap(familiesOf))].filter((f) => !oldFamilies.has(f));

  // Wears.
  const wearsList = storySnap.docs.map((d) => {
    const data = d.data();
    return { date: toDate(data.createdAt) ?? new Date(), fragranceId: String(data.fragranceId ?? ""), data };
  });
  const byFragrance = new Map<string, { times: number; data: Record<string, unknown> }>();
  const byMonth = new Map<number, number>();
  for (const w of wearsList) {
    const entry = byFragrance.get(w.fragranceId) ?? { times: 0, data: w.data };
    entry.times += 1;
    byFragrance.set(w.fragranceId, entry);
    byMonth.set(w.date.getMonth(), (byMonth.get(w.date.getMonth()) ?? 0) + 1);
  }
  const top = [...byFragrance.entries()].sort((a, b) => b[1].times - a[1].times)[0];
  let mostWorn: YearInScent["mostWorn"] = null;
  if (top) {
    const [id, { times, data }] = top;
    const bottle = fragrances.find((f) => f.id === id);
    mostWorn = {
      name: bottle?.name ?? String(data.fragranceName ?? "A fragrance"),
      house: bottle?.brand ?? String(data.brand ?? ""),
      photoURL: bottle?.photoURL ?? (typeof data.photoURL === "string" && data.customPhoto !== true ? data.photoURL : null),
      times,
      families: bottle
        ? familiesOf(bottle)
        : familiesOf({
            accords: Array.isArray(data.accords) ? (data.accords as string[]) : [],
            notes: typeof data.notes === "string" ? data.notes : "",
          }),
    };
  }
  const busiest = [...byMonth.entries()].sort((a, b) => b[1] - a[1])[0];

  // Posts and spritzes (filtered here: one index-free query).
  const postsThisYear = postSnap.docs.filter((d) => inYear(toDate(d.data().createdAt)));
  const spritzes = postsThisYear.reduce((sum, d) => sum + (Number(d.data().spritzCount) || 0), 0);

  // Scent profile of the whole shelf: each bottle's families, weighted.
  const scores = new Map<AccordFamily, number>();
  for (const f of fragrances) {
    for (const share of accordProfile({ accords: f.accords, notes: f.notes }, 4)) {
      scores.set(share.family, (scores.get(share.family) ?? 0) + share.percent);
    }
  }
  const total = [...scores.values()].reduce((a, b) => a + b, 0) || 1;
  const profile = [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([family, score]) => ({
      family,
      label: LABELS.get(family) ?? family,
      percent: Math.max(1, Math.round((score / total) * 100)),
    }));

  return {
    year,
    displayName: profileData?.displayName || user.displayName || "",
    username: profileData?.username ?? null,
    photoURL: profileData?.photoURL ?? null,
    added: addedThisYear.length,
    addedNames: addedThisYear.map((f) => f.name),
    daysPerBottle: addedThisYear.length ? Math.round((elapsedDays / addedThisYear.length) * 10) / 10 : null,
    newFamilies,
    shelfSize: fragrances.length,
    wears: wearsList.length,
    wearDays: new Set(wearsList.map((w) => dayKey(w.date))).size,
    longestStreak: longestStreak(wearsList.map((w) => w.date)),
    mostWorn,
    busiestMonth: busiest ? { month: MONTHS[busiest[0]], wears: busiest[1] } : null,
    spritzes,
    posts: postsThisYear.length,
    profile,
  };
}
