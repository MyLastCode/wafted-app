import AsyncStorage from "@react-native-async-storage/async-storage";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../../firebaseConfig";

// The shared fragrance catalog (~10,000 entries), downloaded once and kept
// on the device. Before this, Catalog Search downloaded every entry on every
// visit: slow, and about 10,000 Firestore reads each time.
//
// Flow: memory (instant) -> saved copy on the device (fast) -> Firestore
// (first launch only, then a quiet background refresh about once a week).

export type CatalogEntry = {
  id: string;
  name: string;
  brand: string;
  year: number | null;
  accords: string[];
  notes: string; // all notes joined; only used for searching
};

// Search-ready version: lowercase, accent-free copies made once at load,
// instead of rebuilding them on every keystroke.
export type IndexedEntry = CatalogEntry & {
  foldedName: string;
  foldedBrand: string;
  foldedAll: string;
};

const CACHE_VERSION = 1; // bump if CatalogEntry's shape changes
const META_KEY = `catalog:v${CACHE_VERSION}:meta`;
const chunkKey = (i: number) => `catalog:v${CACHE_VERSION}:chunk:${i}`;
// AsyncStorage on Android struggles with very large single values, so the
// catalog is saved in pieces.
const CHUNK_SIZE = 1000;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

let memory: IndexedEntry[] | null = null;
// If two screens ask at once, they share one download instead of two.
let inflight: Promise<IndexedEntry[]> | null = null;

// "Lancôme" -> "lancome"
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

function toIndexed(entry: CatalogEntry): IndexedEntry {
  const foldedName = fold(entry.name);
  const foldedBrand = fold(entry.brand);
  return {
    ...entry,
    foldedName,
    foldedBrand,
    foldedAll: `${foldedName} ${foldedBrand} ${fold(entry.accords.join(" "))} ${fold(entry.notes)}`,
  };
}

async function fetchFromFirestore(): Promise<CatalogEntry[]> {
  const snap = await getDocs(
    query(collection(db, "fragrances"), where("status", "==", "approved")),
  );
  return snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      name: data.name || "",
      brand: data.brand || "",
      year: data.year ?? null,
      accords: (data.accords || []).slice(0, 5),
      notes: [
        ...(data.notesTop || []),
        ...(data.notesMiddle || []),
        ...(data.notesBase || []),
      ].join(" "),
    };
  });
}

async function readFromDevice(): Promise<{ entries: CatalogEntry[]; savedAt: number } | null> {
  try {
    const meta = await AsyncStorage.getItem(META_KEY);
    if (!meta) return null;
    const { savedAt, chunks } = JSON.parse(meta) as { savedAt: number; chunks: number };
    const pairs = await AsyncStorage.multiGet(
      Array.from({ length: chunks }, (_, i) => chunkKey(i)),
    );
    const entries: CatalogEntry[] = [];
    for (const [, value] of pairs) {
      if (!value) return null; // a missing piece: treat the whole copy as gone
      entries.push(...(JSON.parse(value) as CatalogEntry[]));
    }
    return { entries, savedAt };
  } catch (error) {
    console.error("Error reading saved catalog:", error);
    return null;
  }
}

async function saveToDevice(entries: CatalogEntry[]) {
  try {
    const pieces: [string, string][] = [];
    for (let i = 0; i * CHUNK_SIZE < entries.length; i++) {
      pieces.push([
        chunkKey(i),
        JSON.stringify(entries.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)),
      ]);
    }
    await AsyncStorage.multiSet(pieces);
    // Written last, so a half-finished save is never read as complete.
    await AsyncStorage.setItem(
      META_KEY,
      JSON.stringify({ savedAt: Date.now(), chunks: pieces.length }),
    );
  } catch (error) {
    console.error("Error saving catalog:", error);
  }
}

async function refreshInBackground(onUpdate?: (catalog: IndexedEntry[]) => void) {
  try {
    const fresh = await fetchFromFirestore();
    if (fresh.length === 0) return;
    memory = fresh.map(toIndexed);
    onUpdate?.(memory);
    await saveToDevice(fresh);
  } catch (error) {
    // The saved copy still works; try again next launch.
    console.error("Error refreshing catalog:", error);
  }
}

export async function loadCatalog(
  onUpdate?: (catalog: IndexedEntry[]) => void,
): Promise<IndexedEntry[]> {
  if (memory) return memory;
  if (inflight) return inflight;

  inflight = (async () => {
    const saved = await readFromDevice();
    if (saved && saved.entries.length > 0) {
      memory = saved.entries.map(toIndexed);
      if (Date.now() - saved.savedAt > MAX_AGE_MS) {
        refreshInBackground(onUpdate); // not awaited: show the saved copy now
      }
      return memory;
    }
    const fresh = await fetchFromFirestore();
    memory = fresh.map(toIndexed);
    saveToDevice(fresh); // not awaited
    return memory;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

// Every word must appear somewhere (name, brand, accords or notes), in any
// order, so "dior sauvage" and "vanilla tom ford" both work. Name matches
// rank above brand matches, which rank above note matches.
export function searchCatalog(
  catalog: IndexedEntry[],
  text: string,
  limit = 50,
): IndexedEntry[] {
  const folded = fold(text.trim());
  const words = folded.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const scored: { entry: IndexedEntry; score: number }[] = [];
  for (const entry of catalog) {
    let score = 0;
    let matchesAll = true;
    for (const word of words) {
      if (!entry.foldedAll.includes(word)) {
        matchesAll = false;
        break;
      }
      if (entry.foldedName.startsWith(word)) score += 4;
      else if (entry.foldedName.includes(word)) score += 3;
      else if (entry.foldedBrand.includes(word)) score += 2;
      else score += 0.5; // matched an accord or note
    }
    if (!matchesAll) continue;
    if (entry.foldedName === folded) score += 10; // exact name typed
    scored.push({ entry, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score || a.entry.name.length - b.entry.name.length,
  );
  return scored.slice(0, limit).map((s) => s.entry);
}
